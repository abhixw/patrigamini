// Journey search and quotes: the bridge between MongoDB/Redis and the pure journey engine
// (src/journeys). Route calculations are done by the engine only; nothing here guesses.

const crypto = require('crypto');
const { performance } = require('perf_hooks');
const Train = require('../models/Train');
const Station = require('../models/Station');
const SeatInventory = require('../models/SeatInventory');
const ApiError = require('../utils/ApiError');
const { toJourneyDate, addDays, formatJourneyDate } = require('../utils/dateUtils');
const { rememberData, getTimetableVersion } = require('../utils/cache');
const { CACHE_TTL, DEFAULT_TRANSFER_MINUTES } = require('../config/constants');
const { seatsLeft, DAY_MINUTES } = require('../utils/trainRoute');
const engine = require('../journeys');
const { resolveSegment } = require('./segmentService');

const ms = (since) => Number((performance.now() - since).toFixed(2));

// --- The compiled timetable, kept in memory --------------------------------------------------
//
// Compiling reads every active train and station; it only needs redoing when one changes.
// Each process keeps its copy with the timetable version it was built for (Redis counter +
// this process's own changes, see utils/cache). A train edit through any server bumps the
// version, so every server rebuilds on its next search. TIMETABLE_MAX_AGE_MS bounds staleness
// from changes made outside the API (seed scripts bump the version; Compass edits do not).
const TIMETABLE_MAX_AGE_MS = 60 * 1000;
let compiled = null; // { version, builtAt, timetable, trainIds, maxSpanDays }
let building = null; // { version, promise }: concurrent searches share one rebuild

const buildTimetable = async (version) => {
  // A fixed order, so every rebuild numbers stations and trains the same way and equal
  // searches always give identical answers (ties included).
  const [trains, stations] = await Promise.all([
    Train.find({ isActive: true }).sort({ trainNumber: 1 }).lean(),
    Station.find().sort({ name: 1 }).collation({ locale: 'en', strength: 2 }).lean(),
  ]);
  const timetable = engine.compileTimetable(trains, stations);
  return {
    version,
    builtAt: Date.now(),
    timetable,
    trainIds: trains.map((train) => train._id),
    maxSpanDays: timetable.patterns.reduce((max, p) => Math.max(max, p.spanDays), 0),
  };
};

const getTimetable = async () => {
  const version = await getTimetableVersion();
  if (compiled && compiled.version === version && Date.now() - compiled.builtAt < TIMETABLE_MAX_AGE_MS) {
    return { entry: compiled, status: 'HIT' };
  }
  if (!building || building.version !== version) {
    const promise = buildTimetable(version);
    building = { version, promise };
    promise
      .then((entry) => {
        // Never replace a newer timetable with one that finished later.
        if (!compiled || compiled.builtAt <= entry.builtAt) compiled = entry;
      })
      .catch(() => {})
      .finally(() => {
        if (building && building.promise === promise) building = null;
      });
  }
  return { entry: await building.promise, status: 'MISS' };
};

// Tests only: forget the compiled timetable (each test starts from an empty database).
const resetTimetable = () => {
  compiled = null;
  building = null;
};

// --- Seats ------------------------------------------------------------------------------------

// Seat counters for every run the search can use, in ONE query (train ids + a date range, on
// the unique { train, journeyDate, classType } index). The engine calls seatsFor(run)
// synchronously, so they are loaded before it starts.
const seatLookup = async ({ trainIds, maxSpanDays }, { date, classType, maxDurationMinutes }) => {
  const journeyDate = toJourneyDate(date);
  const lastDay = Math.ceil((DAY_MINUTES + maxDurationMinutes) / DAY_MINUTES);
  const inventories = await SeatInventory.find(
    {
      train: { $in: trainIds },
      journeyDate: { $gte: addDays(journeyDate, -maxSpanDays), $lte: addDays(journeyDate, lastDay) },
      classType,
    },
    { train: 1, journeyDate: 1, legs: 1, _id: 0 }
  ).lean();
  const byRun = new Map(
    inventories.map((inv) => [`${inv.train}@${formatJourneyDate(inv.journeyDate)}`, inv.legs])
  );
  return (run) => {
    const legs = byRun.get(run.key);
    if (!legs) return null; // nobody has booked this run yet: every seat is free
    // A counter laid out for another route would be refused at booking time ($size guard),
    // so report it as having no seats rather than guess.
    return legs.length === run.pattern.stops.length - 1 ? legs : run.pattern.stops.slice(1).map(() => 0);
  };
};

// --- Search -----------------------------------------------------------------------------------

const SEARCH_FIELDS = [
  'passengers',
  'objective',
  'maxChanges',
  'maxWaitMinutes',
  'maxDurationMinutes',
  'minTransferMinutes',
  'maxBudget',
  'onlyAvailable',
  'k',
];

// The validated request -> a complete, canonical query (defaults filled in), so equal
// searches share one cache entry however they were written.
const normalize = (input) => {
  const query = {
    from: input.from.trim(),
    to: input.to.trim(),
    date: input.date,
    classType: input.classType || 'SL',
  };
  SEARCH_FIELDS.forEach((field) => {
    query[field] = input[field] ?? engine.DEFAULTS[field];
  });
  return query;
};

const placeOf = (timetable, text, label) => {
  const place = engine.resolvePlace(timetable, text);
  if (!place) throw new ApiError(400, `${label}: no station or city called "${text}"`);
  return place;
};

const describePlace = (timetable, place) => ({
  kind: place.kind,
  name: place.name,
  stations: place.stations.map((id) => timetable.stations[id].name),
});

const computeJourneys = async (query, timing) => {
  let started = performance.now();
  const { entry } = await getTimetable();
  timing.timetable = ms(started);
  const { timetable } = entry;

  const from = placeOf(timetable, query.from, 'From');
  const to = placeOf(timetable, query.to, 'To');
  if (from.stations.every((id) => to.stations.includes(id))) {
    throw new ApiError(400, 'From and to are the same place');
  }

  started = performance.now();
  const seatsFor = await seatLookup(entry, query);
  timing.seats = ms(started);

  started = performance.now();
  const result = engine.planJourneys(
    timetable,
    { ...query, origins: from.stations, targets: to.stations },
    seatsFor
  );
  timing.route = ms(started);

  const { stats } = result;
  return {
    query: { ...query, from: describePlace(timetable, from), to: describePlace(timetable, to) },
    direct: result.direct,
    journeys: result.journeys,
    highlights: result.highlights,
    lists: result.lists,
    stats: {
      stations: stats.stations,
      trainRuns: stats.runs,
      departureEvents: stats.departureEvents,
      partialJourneysExplored: stats.labelsExplored,
      spurSearches: stats.spurSearches,
      searchCapped: stats.yenCapped,
      engineMs: Number((stats.networkMs + stats.searchMs).toFixed(2)),
    },
  };
};

// Cached under the data version: any booking, cancellation or train change makes every cached
// search stale at once (seat counts are part of the answer).
const searchJourneys = async (input) => {
  const query = normalize(input);
  // Places are matched case-insensitively, so the cache key ignores their case too.
  const canonical = { ...query, from: query.from.toLowerCase(), to: query.to.toLowerCase() };
  const key = `journeys:${crypto.createHash('sha1').update(JSON.stringify(canonical)).digest('hex')}`;
  const timing = {};
  const { value, status } = await rememberData(key, CACHE_TTL.SEARCH, () => computeJourneys(query, timing));
  return { result: value, cacheStatus: status, timing };
};

// --- Quote --------------------------------------------------------------------------------

// Checks a journey (1 to 4 train segments) against the live database, never a cache: the
// stations and dates are valid, the connections leave enough time at the same station, and
// the seats are there now. A quote and a booking run these same checks; a booking passes its
// transaction's session, so it checks exactly the data it then books from.
// segments: [{ trainId, date (boarding date), from, to }]
// Returns { segments: the resolved segments (see segmentService), quote: what the API returns }.
const checkJourney = async ({ classType, passengers, segments: requested }, session = null) => {
  const trainIds = [...new Set(requested.map((s) => s.trainId))];
  const trains = await Train.find({ _id: { $in: trainIds }, isActive: true }).session(session).lean();
  const trainById = new Map(trains.map((train) => [String(train._id), train]));

  const segments = requested.map((s, index) => {
    const train = trainById.get(String(s.trainId));
    if (!train) throw new ApiError(404, `Segment ${index + 1}: train not found`);
    try {
      return resolveSegment(train, { boardingDate: toJourneyDate(s.date), from: s.from, to: s.to, classType });
    } catch (err) {
      if (err instanceof ApiError) err.message = `Segment ${index + 1}: ${err.message}`;
      throw err;
    }
  });

  // Seats and transfer times, one query each (in turn: a transaction runs one at a time).
  const inventories = await SeatInventory.find(
    { $or: segments.map((s) => ({ train: s.train._id, journeyDate: s.runDate, classType })) },
    { train: 1, journeyDate: 1, legs: 1 }
  )
    .session(session)
    .lean();
  const stations = await Station.find({ name: { $in: segments.map((s) => s.fromStation) } })
    .collation({ locale: 'en', strength: 2 })
    .session(session)
    .lean();
  const legsOf = (s) =>
    (inventories.find((inv) => String(inv.train) === String(s.train._id) && inv.journeyDate.getTime() === s.runDate.getTime()) || {}).legs;
  const transferMinutes = (name) => {
    const station = stations.find((st) => st.name.toLowerCase() === name.toLowerCase());
    return station ? station.minTransferMinutes : DEFAULT_TRANSFER_MINUTES;
  };

  const problems = [];
  const result = segments.map((s, index) => {
    const legs = legsOf(s);
    let left;
    if (!legs) left = s.trainClass.totalSeats;
    else if (legs.length !== s.legs) left = 0;
    else left = seatsLeft(legs, s.fromStop, s.toStop);
    if (left < passengers) problems.push(`Train ${s.train.trainNumber}: only ${left} seat${left === 1 ? '' : 's'} left in ${classType}`);
    return {
      trainId: String(s.train._id),
      trainNumber: s.train.trainNumber,
      trainName: s.train.name,
      runDate: formatJourneyDate(s.runDate),
      boardingDate: formatJourneyDate(s.boardingDate),
      classType,
      from: { station: s.fromStation, stopIndex: s.fromStop },
      to: { station: s.toStation, stopIndex: s.toStop },
      departureAt: s.departureAt,
      arrivalAt: s.arrivalAt,
      durationMinutes: s.durationMinutes,
      fare: s.fare,
      seatsLeft: left,
      available: left >= passengers,
    };
  });

  const connections = segments.slice(1).map((next, i) => {
    const previous = segments[i];
    const sameStation = previous.toStation.toLowerCase() === next.fromStation.toLowerCase();
    const minimum = transferMinutes(next.fromStation);
    const wait = next.absoluteDeparture - previous.absoluteArrival;
    if (!sameStation) {
      problems.push(`Change ${i + 1}: train ${previous.train.trainNumber} ends at ${previous.toStation} but train ${next.train.trainNumber} starts at ${next.fromStation}`);
    } else if (wait < minimum) {
      problems.push(`Change ${i + 1} at ${next.fromStation}: ${wait} min, but at least ${minimum} min are needed`);
    }
    return { station: next.fromStation, waitMinutes: wait, minTransferMinutes: minimum, ok: sameStation && wait >= minimum };
  });

  const farePerPassenger = result.reduce((sum, s) => sum + s.fare, 0);
  const first = segments[0];
  const last = segments[segments.length - 1];
  return {
    segments,
    quote: {
      segments: result,
      connections,
      passengers,
      fare: farePerPassenger,
      totalFare: farePerPassenger * passengers,
      departureAt: first.departureAt,
      arrivalAt: last.arrivalAt,
      durationMinutes: last.absoluteArrival - first.absoluteDeparture,
      bookable: problems.length === 0,
      problems,
    },
  };
};

const quoteJourney = async (request) => (await checkJourney(request)).quote;

// --- Stations ------------------------------------------------------------------------------

// Every station some active train calls at, with its city: for the search form's suggestions
// (a city name such as "Bengaluru" searches all its stations).
const listStations = async () => {
  const { entry } = await getTimetable();
  const served = new Set();
  entry.timetable.patterns.forEach((p) => p.stops.forEach((stop) => served.add(stop.station)));
  return entry.timetable.stations
    .filter((station) => served.has(station.id))
    .map(({ name, code, city }) => ({ name, code, city }))
    .sort((a, b) => a.city.localeCompare(b.city) || a.name.localeCompare(b.name));
};

module.exports = { searchJourneys, checkJourney, quoteJourney, listStations, getTimetable, resetTimetable };
