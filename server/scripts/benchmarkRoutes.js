// Benchmarks the journey engine on its own (no database, no HTTP) on a SIMULATED network.
//
// The network is generated from a fixed seed, so every run measures the same thing:
// stations scattered over a 1,200 x 1,200 km area, some cities with two terminals, and trains
// that run along corridors of nearby stations (not random jumps), at ~55 km/h with short
// halts, running daily or on 3-4 days a week. Fares grow with distance. None of it is real data.
//
// Usage: npm run bench:routes
//   BENCH_STATIONS=300 BENCH_TRAINS=2000 BENCH_QUERIES=60 BENCH_SEED=7 BENCH_JSON=out.json
const fs = require('fs');
const { performance } = require('perf_hooks');
const { compileTimetable, planJourneys } = require('../src/journeys');

const STATIONS = Number(process.env.BENCH_STATIONS || 300);
const TRAINS = Number(process.env.BENCH_TRAINS || 2000);
const QUERIES = Number(process.env.BENCH_QUERIES || 60);
const SEED = Number(process.env.BENCH_SEED || 7);
const DATE = '2030-01-07'; // a Monday
const DAILY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const randomFrom = (seed) => () => {
  let t = (seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const random = randomFrom(SEED);
const int = (min, max) => min + Math.floor(random() * (max - min + 1));
// Whole minutes first, so 23:59.7 becomes 00:00 of the next day and never 23:00.
const clock = (m) => {
  const whole = Math.round(m);
  return `${String(Math.floor(whole / 60) % 24).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
};

const generate = () => {
  const stations = [];
  for (let i = 0; stations.length < STATIONS; i += 1) {
    const x = random() * 1200;
    const y = random() * 1200;
    const city = `City ${i}`;
    stations.push({ name: `${city} Jn`, code: `C${i}`, city, minTransferMinutes: int(10, 30), x, y });
    // Every 8th city has a second terminal a few km away: changing between the two is not allowed.
    if (i % 8 === 0 && stations.length < STATIONS) {
      stations.push({ name: `${city} Terminus`, code: `T${i}`, city, minTransferMinutes: int(10, 30), x: x + 4, y: y + 3 });
    }
  }
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const nearest = stations.map((s) =>
    stations
      .filter((o) => o !== s)
      .sort((a, b) => distance(s, a) - distance(s, b))
      .slice(0, 8)
  );

  const trains = [];
  while (trains.length < TRAINS) {
    const origin = stations[int(0, stations.length - 1)];
    const destination = stations[int(0, stations.length - 1)];
    if (distance(origin, destination) < 250) continue;
    // Corridor: step to whichever nearby station gets closest to the destination.
    const route = [origin];
    while (route[route.length - 1] !== destination && route.length < 25) {
      const here = route[route.length - 1];
      const options = nearest[stations.indexOf(here)].filter((s) => !route.includes(s));
      // The destination itself only once it is one of the nearby stations.
      const next = options.sort((a, b) => distance(a, destination) - distance(b, destination))[0];
      if (!next || distance(next, destination) >= distance(here, destination)) break;
      route.push(next);
    }
    if (route.length < 2 || route[route.length - 1] !== destination) continue;

    let minute = int(0, 23 * 60);
    let km = 0;
    const premium = random() < 0.2 ? 2.2 : 1; // some trains are faster and pricier
    const speed = premium > 1 ? 80 : 55;
    const stops = route.map((station, i) => {
      if (i > 0) {
        const leg = distance(route[i - 1], station);
        km += leg;
        minute = Math.round(minute + Math.max(1, (leg / speed) * 60));
      }
      const fare = Math.round(km * 0.45 * premium);
      const stop = { station: station.name, fares: { SL: fare, '3A': Math.round(fare * 2.6) } };
      if (i > 0) {
        stop.arrivalTime = clock(minute);
        stop.dayOffset = Math.floor(minute / 1440);
      } else {
        stop.dayOffset = 0;
      }
      if (i < route.length - 1) {
        if (i > 0) minute += int(2, 15);
        stop.departureTime = clock(minute);
      }
      return stop;
    });
    // Rounding can make two consecutive fares equal; fares must strictly increase.
    for (let i = 1; i < stops.length; i += 1) {
      ['SL', '3A'].forEach((c) => {
        if (stops[i].fares[c] <= stops[i - 1].fares[c]) stops[i].fares[c] = stops[i - 1].fares[c] + 1;
      });
    }
    trains.push({
      _id: `sim-${trains.length}`,
      trainNumber: String(20000 + trains.length),
      name: `Simulated ${trains.length}`,
      runningDays: random() < 0.6 ? DAILY : DAILY.filter(() => random() < 0.5).concat('Mon').filter((d, i, a) => a.indexOf(d) === i),
      isActive: true,
      classes: [
        { type: 'SL', totalSeats: 72 },
        { type: '3A', totalSeats: 64 },
      ],
      stops,
    });
  }
  return { stations, trains, distance };
};

const percentile = (values, p) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
};
const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;
const gc = () => global.gc && global.gc();

const run = () => {
  const { stations, trains, distance } = generate();
  const stopCount = trains.reduce((n, t) => n + t.stops.length, 0);

  gc();
  const heapBefore = process.memoryUsage().heapUsed;
  const compileStart = performance.now();
  const timetable = compileTimetable(trains, stations);
  const compileMs = performance.now() - compileStart;
  gc();
  const timetableBytes = process.memoryUsage().heapUsed - heapBefore;

  // Queries between stations 400-900 km apart, mostly needing at least one change.
  const queries = [];
  while (queries.length < QUERIES) {
    const a = stations[int(0, stations.length - 1)];
    const b = stations[int(0, stations.length - 1)];
    const d = distance(a, b);
    if (d < 400 || d > 900) continue;
    queries.push({
      origins: [timetable.byName.get(a.name.toLowerCase()).id],
      targets: [timetable.byName.get(b.name.toLowerCase()).id],
      date: DATE,
      classType: 'SL',
    });
  }

  // Warm-up (JIT), not measured.
  planJourneys(timetable, queries[0]);

  const rows = [];
  queries.forEach((query) => {
    gc();
    const heapStart = process.memoryUsage().heapUsed;
    const start = performance.now();
    const result = planJourneys(timetable, query);
    const totalMs = performance.now() - start;
    const allocated = process.memoryUsage().heapUsed - heapStart;
    const best = result.highlights.cheapest;
    const greedy = result.stats.greedy.CHEAPEST;
    rows.push({
      totalMs,
      networkMs: result.stats.networkMs,
      searchMs: result.stats.searchMs,
      explored: result.stats.labelsExplored,
      created: result.stats.labelsCreated,
      prunedByEstimate: result.stats.prunedByEstimate,
      spurSearches: result.stats.spurSearches,
      runs: result.stats.runs,
      events: result.stats.departureEvents,
      alternatives: new Set(Object.values(result.lists).flat().map((j) => j.runs)).size,
      found: Boolean(best),
      greedyFound: greedy.found,
      greedyGap: best && greedy.found ? (greedy.cost[0] - best.fare) / best.fare : null,
      capped: result.stats.yenCapped,
      allocated,
    });
  });

  const col = (name) => rows.map((r) => r[name]);
  const stat = (name, digits = 2) => ({
    p50: Number(percentile(col(name), 50).toFixed(digits)),
    p95: Number(percentile(col(name), 95).toFixed(digits)),
    max: Number(Math.max(...col(name)).toFixed(digits)),
  });
  const withJourneys = rows.filter((r) => r.found);
  const greedyBoth = withJourneys.filter((r) => r.greedyFound);
  const summary = {
    network: { stations: stations.length, trains: trains.length, stops: stopCount, seed: SEED, simulated: true },
    compileMs: Number(compileMs.toFixed(1)),
    timetableMemory: global.gc ? mb(timetableBytes) : 'run with --expose-gc',
    queries: rows.length,
    queriesWithJourneys: withJourneys.length,
    totalMs: stat('totalMs'),
    networkMs: stat('networkMs'),
    searchMs: stat('searchMs'),
    labelsExplored: stat('explored', 0),
    labelsCreated: stat('created', 0),
    spurSearches: stat('spurSearches', 0),
    runsInWindow: stat('runs', 0),
    departureEvents: stat('events', 0),
    alternativesFound: stat('alternatives', 0),
    allocatedPerSearch: { p50: mb(percentile(col('allocated'), 50)), p95: mb(percentile(col('allocated'), 95)) },
    yenCapped: rows.filter((r) => r.capped).length,
    greedy: {
      foundWhenJourneyExists: `${greedyBoth.length}/${withJourneys.length}`,
      exactlyOptimal: `${greedyBoth.filter((r) => r.greedyGap === 0).length}/${greedyBoth.length}`,
      medianFareGapWhenFound: greedyBoth.length ? `${(percentile(greedyBoth.map((r) => r.greedyGap), 50) * 100).toFixed(1)}%` : 'n/a',
      worstFareGapWhenFound: greedyBoth.length ? `${(Math.max(...greedyBoth.map((r) => r.greedyGap)) * 100).toFixed(1)}%` : 'n/a',
    },
  };

  console.log(`\nJourney engine benchmark (SIMULATED network, seed ${SEED}, Node ${process.version})\n`);
  console.log(`Network: ${stations.length} stations, ${trains.length} trains, ${stopCount} stops`);
  console.log(`Timetable compile: ${summary.compileMs} ms, kept in memory: ${summary.timetableMemory}`);
  console.log(`Queries: ${rows.length} (${withJourneys.length} with at least one journey), each runs Cheapest + Fastest + Fewest changes (k = 5) + Balanced + direct list\n`);
  const line = (label, s, unit = '') => console.log(`  ${label.padEnd(30)} p50 ${String(s.p50).padStart(8)}${unit}   p95 ${String(s.p95).padStart(8)}${unit}   max ${String(s.max).padStart(8)}${unit}`);
  line('Total per search', summary.totalMs, ' ms');
  line('  calendar network build', summary.networkMs, ' ms');
  line('  searches', summary.searchMs, ' ms');
  line('Train runs in window', summary.runsInWindow);
  line('Departure events', summary.departureEvents);
  line('Partial journeys explored', summary.labelsExplored);
  line('Partial journeys created', summary.labelsCreated);
  line('Yen spur searches', summary.spurSearches);
  line('Distinct journeys found', summary.alternativesFound);
  console.log(`  Memory allocated per search     p50 ${summary.allocatedPerSearch.p50}, p95 ${summary.allocatedPerSearch.p95} (garbage, freed after)`);
  console.log(`  Yen iteration cap reached       ${summary.yenCapped} of ${rows.length}`);
  console.log(`\nGreedy (used only as a pruning bound):`);
  console.log(`  found a journey when one exists ${summary.greedy.foundWhenJourneyExists}`);
  console.log(`  equal to the cheapest            ${summary.greedy.exactlyOptimal}`);
  console.log(`  fare above the cheapest          median ${summary.greedy.medianFareGapWhenFound}, worst ${summary.greedy.worstFareGapWhenFound}\n`);

  if (process.env.BENCH_JSON) fs.writeFileSync(process.env.BENCH_JSON, JSON.stringify(summary, null, 2));
};

run();
