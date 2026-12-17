// Smart Journey Optimizer: the entry point of the journey engine.
// Pure: it takes a compiled timetable, a query and a seat lookup, and returns journeys. It never
// touches the database, so it can be tested and benchmarked on its own.

const { performance } = require('perf_hooks');
const {
  DAY,
  buildSearchNetwork,
  trainsToTargets,
  lowerBoundsToTargets,
  compileTimetable,
  resolvePlace,
} = require('./network');
const { greedy, yen, enumerateJourneys, chainOf, runSequence, legSeats, AT_STATION } = require('./search');
const { OBJECTIVES, rankBalanced } = require('./objectives');
const { addDays, toJourneyDate, formatJourneyDate } = require('../utils/dateUtils');

const SEARCH_OBJECTIVES = ['CHEAPEST', 'FASTEST', 'FEWEST_CHANGES'];

const DEFAULTS = {
  passengers: 1,
  maxChanges: 2,
  maxWaitMinutes: 6 * 60,
  maxDurationMinutes: 72 * 60,
  minTransferMinutes: 0, // the passenger's own buffer; each station's minimum applies anyway
  maxBudget: null, // per passenger
  onlyAvailable: true,
  objective: 'BALANCED',
  k: 5,
};

// Minutes after midnight of the journey date -> calendar date and clock time.
const clockAt = (date, minutes) => {
  const day = Math.floor(minutes / DAY);
  const inDay = minutes - day * DAY;
  return {
    date: formatJourneyDate(addDays(toJourneyDate(date), day)),
    time: `${String(Math.floor(inDay / 60)).padStart(2, '0')}:${String(inDay % 60).padStart(2, '0')}`,
    dayOffset: day,
  };
};

// A search label -> the journey the API returns: one segment per train, with times, fare and
// the seats left on that train for the stretch travelled.
const toJourney = (ctx, label) => {
  const { query, timetable } = ctx;
  const segments = [];
  const waits = [];
  let open = null;

  chainOf(label).forEach((step) => {
    if (step.edge && step.edge.startsWith('b|')) {
      if (segments.length > 0) {
        const previous = segments[segments.length - 1];
        waits.push({ station: timetable.stations[step.station].name, minutes: step.time - previous.arrival });
      }
      open = { run: step.run, from: step.stop, departure: step.time };
    } else if (step.kind === AT_STATION && open) {
      const { run } = open;
      const { stops } = run.pattern;
      let seatsLeft = Infinity;
      for (let leg = open.from; leg < step.stop; leg += 1) seatsLeft = Math.min(seatsLeft, legSeats(ctx, run, leg));
      segments.push({
        trainId: run.pattern.trainId,
        trainNumber: run.pattern.trainNumber,
        trainName: run.pattern.name,
        runDate: run.runDate,
        classType: query.classType,
        from: { station: timetable.stations[stops[open.from].station].name, stopIndex: open.from },
        to: { station: timetable.stations[stops[step.stop].station].name, stopIndex: step.stop },
        departure: open.departure,
        arrival: step.time,
        departureAt: clockAt(query.date, open.departure),
        arrivalAt: clockAt(query.date, step.time),
        durationMinutes: step.time - open.departure,
        fare: stops[step.stop].fares[query.classType] - stops[open.from].fares[query.classType],
        seatsLeft,
        available: seatsLeft >= query.passengers,
      });
      open = null;
    }
  });

  const first = segments[0];
  const last = segments[segments.length - 1];
  return {
    id: segments.map((s) => `${s.trainId}@${s.runDate}:${s.from.stopIndex}-${s.to.stopIndex}`).join('>'),
    runs: runSequence(label),
    segments,
    fare: label.fare,
    totalFare: label.fare * query.passengers,
    departure: first.departure,
    arrival: last.arrival,
    departureAt: first.departureAt,
    arrivalAt: last.arrivalAt,
    durationMinutes: last.arrival - first.departure,
    changes: segments.length - 1,
    waits,
    totalWaitMinutes: waits.reduce((sum, w) => sum + w.minutes, 0),
    available: segments.every((s) => s.available),
  };
};

// Trains that go from an origin to a destination without a change, sold out or not (the
// passenger should see a direct train even when it is full). One entry per train run: the
// shortest way to ride it between the two places.
const directTrains = (ctx) => {
  const directCtx = {
    ...ctx,
    maxRides: 1,
    query: { ...ctx.query, onlyAvailable: false, maxBudget: null },
  };
  const bestByRun = new Map();
  enumerateJourneys(directCtx).forEach((label) => {
    const journey = toJourney(directCtx, label);
    const current = bestByRun.get(journey.runs);
    if (!current || journey.durationMinutes < current.durationMinutes) bestByRun.set(journey.runs, journey);
  });
  return [...bestByRun.values()]
    .map((journey) => ({ ...journey, available: journey.segments[0].seatsLeft >= ctx.query.passengers }))
    .sort((a, b) => a.departure - b.departure);
};

const emptyStats = () => ({
  labelsExplored: 0,
  labelsCreated: 0,
  prunedDominated: 0,
  prunedByBound: 0,
  prunedByEstimate: 0,
  spurSearches: 0,
  yenCapped: false,
});

// Everything one search needs: the calendar network, the BFS bounds, the constraints.
// query: { origins: [stationId], targets: [stationId], date, classType, ...DEFAULTS }
// seatsFor(run): the run's seat counter legs for the class, or null if it has none yet.
const createContext = (timetable, rawQuery, seatsFor = () => null) => {
  const query = { ...DEFAULTS, ...rawQuery };
  const targets = new Set(query.targets);
  return {
    timetable,
    network: buildSearchNetwork(timetable, query),
    query,
    seatsFor,
    origins: new Set(query.origins.filter((id) => !targets.has(id))),
    targets,
    hops: trainsToTargets(timetable, targets, query.classType),
    lower: lowerBoundsToTargets(timetable, targets, query.classType),
    boardEstimates: new Map(),
    maxRides: query.maxChanges + 1,
    stats: emptyStats(),
    bounds: {},
  };
};

const planJourneys = (timetable, rawQuery, seatsFor) => {
  const started = performance.now();
  const ctx = createContext(timetable, rawQuery, seatsFor);
  const { query, network, stats } = ctx;
  const built = performance.now();

  // Greedy first: each feasible journey it finds bounds the exact search for that objective.
  stats.greedy = {};
  SEARCH_OBJECTIVES.forEach((objective) => {
    const found = greedy(ctx, objective);
    ctx.bounds[objective] = found ? OBJECTIVES[objective](found) : null;
    stats.greedy[objective] = found ? { found: true, cost: ctx.bounds[objective] } : { found: false };
  });

  const lists = {};
  SEARCH_OBJECTIVES.forEach((objective) => {
    lists[objective] = yen(ctx, objective, query.k).map((label) => toJourney(ctx, label));
  });

  // BALANCED ranks every distinct journey the three searches found.
  const pool = new Map();
  SEARCH_OBJECTIVES.forEach((objective) =>
    lists[objective].forEach((journey) => {
      if (!pool.has(journey.runs)) pool.set(journey.runs, journey);
    })
  );
  lists.BALANCED = rankBalanced([...pool.values()]).slice(0, query.k);

  const direct = directTrains(ctx);
  const finished = performance.now();

  return {
    direct,
    journeys: lists[query.objective],
    highlights: {
      cheapest: lists.CHEAPEST[0] || null,
      fastest: lists.FASTEST[0] || null,
      fewestChanges: lists.FEWEST_CHANGES[0] || null,
      balanced: lists.BALANCED[0] || null,
    },
    lists,
    stats: {
      ...stats,
      stations: timetable.stations.length,
      runs: network.runs.length,
      departureEvents: network.eventCount,
      networkMs: Number((built - started).toFixed(2)),
      searchMs: Number((finished - built).toFixed(2)),
    },
  };
};

module.exports = {
  DEFAULTS,
  SEARCH_OBJECTIVES,
  OBJECTIVES: Object.keys(OBJECTIVES).concat('BALANCED'),
  compileTimetable,
  resolvePlace,
  createContext,
  planJourneys,
  toJourney,
  clockAt,
};
