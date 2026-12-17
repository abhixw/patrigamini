// Proves that journeys of several trains are all-or-nothing under load, and times them.
//   1. More journeys than seats arrive together: exactly the seats are sold, and a refused
//      journey leaves nothing behind on its other train.
//   2. Every journey is cancelled several times at once: its seats come back exactly once.
//   3. Timing with enough seats for everybody: passengers on different days, then all of them
//      on the same two trains and day (the worst case: every booking wants the same counters).
//
// It creates two SIMULATED trains and a temporary user, and deletes them and everything booked
// on them at the end (and at the start, if an earlier run was interrupted).
//
// Usage: start the server (npm run dev), then run: npm run concurrency:journeys
// MongoDB must be a replica set (see the README), because journeys use transactions.
require('dotenv').config();
const { performance } = require('perf_hooks');
const mongoose = require('mongoose');
const Train = require('../src/models/Train');
const Booking = require('../src/models/Booking');
const Journey = require('../src/models/Journey');
const SeatInventory = require('../src/models/SeatInventory');
const User = require('../src/models/User');
const { PORTALS, signToken } = require('../src/utils/auth');
const { today, addDays, formatJourneyDate, toJourneyDate } = require('../src/utils/dateUtils');
const { invalidateDataStandalone } = require('../src/utils/cache');

const API_URL = process.env.API_URL || `http://localhost:${process.env.PORT || 5050}/api`;
const SEATS = 5; // on the second train
const RIVALS = 30; // journeys wanting them at the same moment
const CANCELS = 3; // cancel requests per journey, at the same moment
const TIMED = 200; // journeys per timing run
const CONCURRENCY = [1, 10, 25];

const TRAIN_NAME = 'Load Test Train (SIMULATED)';
const EMAIL = 'journey-load-test@patrigamini.local';
const STATIONS = ['Load Test A', 'Load Test B', 'Load Test C'];
const DAILY = Train.WEEKDAYS;

const cleanUp = async () => {
  const trains = await Train.find({ name: TRAIN_NAME }, { _id: 1 }).lean();
  const users = await User.find({ email: EMAIL }, { _id: 1 }).lean();
  const onTrains = { train: { $in: trains.map((t) => t._id) } };
  await Booking.deleteMany(onTrains);
  await Journey.deleteMany({ user: { $in: users.map((u) => u._id) } });
  await SeatInventory.deleteMany(onTrains);
  await Train.deleteMany({ name: TRAIN_NAME });
  await User.deleteMany({ email: EMAIL });
  await invalidateDataStandalone({ timetable: true });
};

const createTrain = (trainNumber, totalSeats, [from, departureTime], [to, arrivalTime]) =>
  Train.create({
    trainNumber,
    name: TRAIN_NAME,
    runningDays: DAILY,
    classes: [{ type: 'SL', totalSeats }],
    stops: [
      { station: from, departureTime, dayOffset: 0, fares: { SL: 0 } },
      { station: to, arrivalTime, dayOffset: 0, fares: { SL: 100 } },
    ],
  });

const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
const count = (results, status) => results.filter((r) => r.status === status).length;

// Runs jobs with at most `limit` in flight.
const runPool = async (jobs, limit) => {
  const results = [];
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const index = next;
      next += 1;
      results[index] = await jobs[index]();
    }
  };
  await Promise.all(Array.from({ length: limit }, worker));
  return results;
};

const run = async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const health = await fetch(`${API_URL}/health`).catch(() => null);
  if (!health || !health.ok) throw new Error(`API is not running at ${API_URL}. Start it with "npm run dev".`);

  await cleanUp();
  const failures = [];
  const check = (ok, text) => {
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${text}`);
    if (!ok) failures.push(text);
  };

  try {
    const first = await createTrain('99901', 500, [STATIONS[0], '06:00'], [STATIONS[1], '09:00']);
    const second = await createTrain('99902', 500, [STATIONS[1], '12:00'], [STATIONS[2], '15:00']);
    await invalidateDataStandalone({ timetable: true });
    // Signed with the server's JWT_SECRET (same .env), as a login would be. This account
    // can't log in: its hash is not a real bcrypt hash.
    const user = await User.create({ name: 'Journey Load Test', email: EMAIL, passwordHash: 'not-a-login-account' });
    const cookie = `${PORTALS.user.cookie}=${signToken(user, 'user')}`;

    const call = async (method, path, body) => {
      const started = performance.now();
      const res = await fetch(`${API_URL}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: body && JSON.stringify(body),
      });
      const json = await res.json();
      return { status: res.status, body: json, ms: performance.now() - started };
    };
    const book = (date) =>
      call('POST', '/journeys/book', {
        classType: 'SL',
        contactPhone: '9000000000',
        passengers: [{ name: 'Load Test', age: 30, gender: 'Other' }],
        segments: [
          { trainId: first._id, date, from: STATIONS[0], to: STATIONS[1] },
          { trainId: second._id, date, from: STATIONS[1], to: STATIONS[2] },
        ],
      });
    const seats = async (train, date) =>
      (await SeatInventory.findOne({ train: train._id, journeyDate: toJourneyDate(date), classType: 'SL' })).legs[0];
    const day = (n) => formatJourneyDate(addDays(today(), n));

    // --- 1. More journeys than seats ---
    const tight = day(1);
    await SeatInventory.create([
      { train: first._id, journeyDate: toJourneyDate(tight), classType: 'SL', legs: [RIVALS] },
      { train: second._id, journeyDate: toJourneyDate(tight), classType: 'SL', legs: [SEATS] },
    ]);
    console.log(`\n${RIVALS} journeys at once; the first train has ${RIVALS} seats, the second ${SEATS}`);
    const rivals = await Promise.all(Array.from({ length: RIVALS }, () => book(tight)));
    const booked = rivals.filter((r) => r.status === 201).map((r) => r.body.data);
    check(booked.length === SEATS, `${booked.length} booked (201)`);
    check(count(rivals, 409) === RIVALS - SEATS, `${count(rivals, 409)} refused (409)`);
    check((await seats(second, tight)) === 0, `second train: ${await seats(second, tight)} seats left`);
    check(
      (await seats(first, tight)) === RIVALS - SEATS,
      `first train: ${await seats(first, tight)} seats left, so no refused journey kept one`
    );
    const saved = await Booking.countDocuments({ user: user._id });
    check(saved === SEATS * 2, `${saved} bookings saved, 2 per journey`);

    // --- 2. Each journey cancelled several times at once ---
    console.log(`\n${CANCELS} cancel requests at once for each of those ${booked.length} journeys`);
    const cancels = await Promise.all(
      booked.flatMap(({ reference }) =>
        Array.from({ length: CANCELS }, () => call('PATCH', `/journeys/${reference}/cancel`))
      )
    );
    check(count(cancels, 200) === booked.length, `${count(cancels, 200)} cancelled (200)`);
    check(count(cancels, 409) === booked.length * (CANCELS - 1), `${count(cancels, 409)} refused (409)`);
    check(
      (await seats(first, tight)) === RIVALS && (await seats(second, tight)) === SEATS,
      'every seat is back, once'
    );

    // --- 3. Timing ---
    console.log(`\nTiming: ${TIMED} journeys of 2 trains each`);
    console.log('  trains        at once   p50 ms   p95 ms   max ms   journeys/s   not booked');
    let dayNumber = 2;
    for (const [label, days] of [['different days', 50], ['same day', 1]]) {
      for (const limit of CONCURRENCY) {
        const from = dayNumber;
        const dates = Array.from({ length: days }, (_, i) => day(from + i));
        // Different days share the calendar, so start each run with free seats.
        await SeatInventory.deleteMany({ train: { $in: [first._id, second._id] }, journeyDate: { $gt: toJourneyDate(tight) } });
        const started = performance.now();
        const results = await runPool(Array.from({ length: TIMED }, (_, i) => () => book(dates[i % days])), limit);
        const seconds = (performance.now() - started) / 1000;
        const times = results.map((r) => r.ms).sort((a, b) => a - b);
        const cells = [percentile(times, 0.5), percentile(times, 0.95), times[times.length - 1], TIMED / seconds];
        const missed = TIMED - count(results, 201);
        console.log(
          `  ${label.padEnd(14)}${String(limit).padStart(7)}${cells.map((n) => n.toFixed(1).padStart(9)).join('')}${String(missed).padStart(13)}`
        );
        if (missed > 0) failures.push(`${missed} journeys not booked (${label}, ${limit} at once)`);
      }
    }
  } finally {
    await cleanUp();
  }

  console.log(failures.length ? `\nFAIL: ${failures.join('; ')}` : '\nPASS: every journey was all or nothing.');
  return failures.length === 0;
};

run()
  .then(async (passed) => {
    await mongoose.disconnect();
    process.exit(passed ? 0 : 1);
  })
  .catch(async (err) => {
    console.error('Journey concurrency test failed to run:', err.message);
    await mongoose.disconnect();
    process.exit(1);
  });
