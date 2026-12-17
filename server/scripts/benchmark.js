// Latency benchmark for the running API.
//
// Measures each user-facing operation the way the React app performs it, many times, and
// reports p50 / p95 / p99 latency (milliseconds, measured in this process from sending the
// request to receiving the full body). It also runs a concurrent load test on the hottest
// endpoint (search) to report throughput.
//
// Usage: start the API (npm run dev, or npm start), then:  npm run bench
// Options (env): API_URL, ROUNDS (default 300), BENCH_JSON=path (also write results as JSON)
//
// Numbers are for whatever machine and network you run it on. Against localhost they measure
// server + database + cache time, not internet round-trip time.
require('dotenv').config();
const fs = require('fs');
const mongoose = require('mongoose');
const Redis = require('ioredis');
const Train = require('../src/models/Train');
const Booking = require('../src/models/Booking');
const User = require('../src/models/User');
const { PORTALS, signToken } = require('../src/utils/auth');
const { today, addDays, getWeekday, formatJourneyDate } = require('../src/utils/dateUtils');
const { invalidateDataStandalone } = require('../src/utils/cache');

const API_URL = process.env.API_URL || `http://localhost:${process.env.PORT || 5050}/api`;
const ROUNDS = Number(process.env.ROUNDS) || 300;
const WARMUP = 20;
const LOAD_REQUESTS = 3000;
const LOAD_CONCURRENCY = 50;
const VERSION_KEY = 'patrigamini:data-version';

const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
const round = (n) => Math.round(n * 100) / 100;

const summarize = (name, times, extra = {}) => {
  const sorted = [...times].sort((a, b) => a - b);
  return {
    scenario: name,
    requests: times.length,
    p50: round(percentile(sorted, 50)),
    p95: round(percentile(sorted, 95)),
    p99: round(percentile(sorted, 99)),
    mean: round(times.reduce((a, b) => a + b, 0) / times.length),
    ...extra,
  };
};

// One HTTP call; returns { ms, status, bytes, headers, json }.
const call = async (path, { method = 'GET', cookie, body } = {}) => {
  const started = performance.now();
  const res = await fetch(API_URL + path, {
    method,
    headers: {
      ...(body && { 'Content-Type': 'application/json' }),
      ...(cookie && { Cookie: cookie }),
    },
    body: body && JSON.stringify(body),
  });
  const buffer = await res.arrayBuffer();
  const ms = performance.now() - started;
  const text = Buffer.from(buffer).toString();
  return { ms, status: res.status, bytes: buffer.byteLength, headers: res.headers, json: text ? JSON.parse(text) : null };
};

// Runs an operation WARMUP + ROUNDS times, one after another, timing only the measured rounds.
// `op` returns the elapsed ms for one operation (it may make several HTTP calls).
const measure = async (name, op, { rounds = ROUNDS, extra } = {}) => {
  for (let i = 0; i < WARMUP; i += 1) await op(i);
  const times = [];
  for (let i = 0; i < rounds; i += 1) times.push(await op(i));
  return summarize(name, times, extra ? await extra() : {});
};

const nextRunningDate = (train, startOffset = 1) => {
  for (let i = startOffset; i < startOffset + 7; i += 1) {
    const date = addDays(today(), i);
    if (train.runningDays.includes(getWeekday(date))) return formatJourneyDate(date);
  }
  throw new Error(`Train ${train.trainNumber} has no running day`);
};

const run = async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const health = await fetch(`${API_URL}/health`).catch(() => null);
  if (!health || !health.ok) throw new Error(`API is not running at ${API_URL}`);

  const train = await Train.findOne({ trainNumber: '12952', isActive: true }) || (await Train.findOne({ isActive: true }));
  if (!train) throw new Error('No active trains. Run "npm run seed" first.');
  const date = nextRunningDate(train);
  const search = `/trains/search?from=${encodeURIComponent(train.source)}&to=${encodeURIComponent(train.destination)}&date=${date}`;
  const classType = train.classes[0].type;

  // A temporary signed-in user (deleted at the end), like the concurrency script.
  const loadUser = await User.create({
    name: 'Benchmark',
    email: `bench-${Date.now()}@patrigamini.local`,
    passwordHash: 'not-a-login-account',
  });
  const cookie = `${PORTALS.user.cookie}=${signToken(loadUser, 'user')}`;

  // Used only to force cache misses: bumping the data version is exactly what a write does.
  const redis = process.env.REDIS_URL ? new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 1 }) : null;

  // The new single-call endpoints, if this version of the API has them.
  const hasAvailability = (await call(`/trains/${train._id}/availability?date=${date}`)).status === 200;
  const hasStations = (await call('/trains/stations')).status === 200;

  const results = [];
  const step = (r) => {
    results.push(r);
    console.log(`  ${r.scenario.padEnd(34)} p50 ${String(r.p50).padStart(6)} ms   p95 ${String(r.p95).padStart(6)} ms   p99 ${String(r.p99).padStart(6)} ms`);
  };

  console.log(`\nAPI ${API_URL}  |  ${ROUNDS} measured requests per scenario (after ${WARMUP} warm-up)\n`);

  step(await measure('Health check (baseline floor)', async () => (await call('/health')).ms));

  let lastHit;
  step(await measure('Search, served from cache', async () => {
    const r = await call(search);
    lastHit = r.headers.get('x-cache');
    return r.ms;
  }, { extra: async () => ({ cache: lastHit }) }));

  if (redis) {
    let misses = 0;
    step(await measure('Search, cache miss (MongoDB)', async () => {
      await redis.incr(VERSION_KEY); // invalidate, so this request must go to the database
      const r = await call(search);
      if (r.headers.get('x-cache') === 'MISS') misses += 1;
      return r.ms;
    }, { extra: async () => ({ missRate: `${misses}/${ROUNDS + WARMUP}` }) }));
  }

  let stationBytes;
  step(await measure('Station suggestions', async () => {
    const r = await call(hasStations ? '/trains/stations' : '/trains');
    stationBytes = r.bytes;
    return r.ms;
  }, { extra: async () => ({ endpoint: hasStations ? 'GET /trains/stations' : 'GET /trains (full list)', bytes: stationBytes }) }));

  step(await measure('Booking page data', async () => {
    if (hasAvailability) return (await call(`/trains/${train._id}/availability?date=${date}`)).ms;
    // Old flow: load the train, THEN search its route to find the seats left (two round trips).
    const t = await call(`/trains/${train._id}`);
    const s = await call(`/trains/search?from=${encodeURIComponent(t.json.data.source)}&to=${encodeURIComponent(t.json.data.destination)}&date=${date}`);
    return t.ms + s.ms;
  }, { extra: async () => ({ calls: hasAvailability ? 1 : 2 }) }));

  step(await measure('Session check (GET /auth/me)', async () => (await call('/auth/me', { cookie })).ms));

  // Book one seat, then cancel it (not timed) so the seat count is restored every round.
  step(await measure('Create booking', async () => {
    const r = await call('/bookings', {
      method: 'POST',
      cookie,
      body: { trainId: train._id.toString(), journeyDate: date, classType, contactPhone: '9000000000', passengers: [{ name: 'Bench', age: 30, gender: 'Other' }] },
    });
    if (r.status !== 201) throw new Error(`Booking failed with ${r.status}: ${JSON.stringify(r.json)}`);
    await call(`/bookings/pnr/${r.json.data.pnr}/cancel`, { method: 'PATCH', cookie });
    return r.ms;
  }, { rounds: Math.min(ROUNDS, 200) }));

  // Throughput: many clients searching at once.
  await call(search); // make sure it is cached
  const loadTimes = [];
  let next = 0;
  const started = performance.now();
  await Promise.all(Array.from({ length: LOAD_CONCURRENCY }, async () => {
    while (next < LOAD_REQUESTS) {
      next += 1;
      loadTimes.push((await call(search)).ms);
    }
  }));
  const seconds = (performance.now() - started) / 1000;
  const load = summarize(`Search under load (${LOAD_CONCURRENCY} concurrent)`, loadTimes, { throughput: Math.round(LOAD_REQUESTS / seconds) });
  step(load);
  console.log(`\n  Throughput: ${load.throughput} requests/second (${LOAD_REQUESTS} cached searches, ${LOAD_CONCURRENCY} at a time)\n`);
  results.forEach((r) => r.endpoint && console.log(`  Station suggestions use ${r.endpoint}, ${r.bytes} bytes per response`));

  if (process.env.BENCH_JSON) {
    fs.writeFileSync(process.env.BENCH_JSON, JSON.stringify({ api: API_URL, rounds: ROUNDS, at: new Date().toISOString(), node: process.version, results }, null, 2));
    console.log(`  Results written to ${process.env.BENCH_JSON}`);
  }

  // Clean up everything the benchmark created.
  await Booking.deleteMany({ user: loadUser._id });
  await User.deleteOne({ _id: loadUser._id });
  if (redis) redis.disconnect();
  await invalidateDataStandalone();
};

run()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    console.error('Benchmark failed:', err.message);
    await mongoose.disconnect();
    process.exit(1);
  });
