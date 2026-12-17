// The railway network the journey engine searches.
//
// compileTimetable() turns trains and stations into a compact, read-only structure. It only
// changes when a train or station changes, so the caller can keep it in memory between searches.
// buildSearchNetwork() then lays that timetable out on a real calendar for one search: every
// train RUN (a train on a date it actually runs) inside the search window, with its stop times
// as minutes after midnight of the journey date. Overnight and multi-day trains are then just
// larger numbers: 1:30 on the day after the journey date is 1530.
//
// Times are Indian Standard Time throughout (India has no daylight saving time).

const { stopTimes, routeStops } = require('../utils/trainRoute');
const { toJourneyDate, addDays, formatJourneyDate, getWeekday } = require('../utils/dateUtils');
const { DEFAULT_TRANSFER_MINUTES } = require('../config/constants');
const MinHeap = require('./heap');

const DAY = 24 * 60;
const key = (text) => text.trim().toLowerCase();
const plainFares = (fares) => (fares && typeof fares.toObject === 'function' ? fares.toObject() : { ...fares });

const compileTimetable = (trains, stationRecords = []) => {
  const stations = [];
  const byName = new Map();
  const byCity = new Map();

  // A station mentioned by a train but without a Station record counts as its own city.
  const addStation = ({ name, city, code, minTransferMinutes }) => {
    const existing = byName.get(key(name));
    if (existing) return existing;
    const station = {
      id: stations.length,
      name,
      city: city || name,
      code: code || null,
      minTransferMinutes: minTransferMinutes ?? DEFAULT_TRANSFER_MINUTES,
    };
    stations.push(station);
    byName.set(key(name), station);
    if (!byCity.has(key(station.city))) byCity.set(key(station.city), []);
    byCity.get(key(station.city)).push(station);
    return station;
  };
  stationRecords.forEach(addStation);

  const patterns = trains
    .filter((train) => train.isActive !== false)
    .map((train) => {
      const stops = routeStops(train).map((stop) => {
        const { arrival, departure } = stopTimes(stop);
        return { station: addStation({ name: stop.station }).id, arrival, departure, fares: plainFares(stop.fares) };
      });
      return {
        trainId: String(train._id),
        trainNumber: train.trainNumber,
        name: train.name,
        runningDays: new Set(train.runningDays),
        totalSeats: new Map(train.classes.map((cls) => [cls.type, cls.totalSeats])),
        stops,
        // Days from the origin departure to the last arrival (0 for a same-day train).
        spanDays: Math.floor(stops[stops.length - 1].arrival / DAY),
      };
    });

  // Station graphs ignoring times, one per class (a search only uses trains that have its
  // class). Edge u -> v when such a train calls at u and later at v, with the lowest fare and
  // the shortest ride time any such train offers between them. reachableFrom is used by BFS,
  // edgesInto by the reverse Dijkstra in lowerBoundsToTargets.
  const reachableFrom = {};
  const edgesInto = {};
  patterns.forEach(({ stops, totalSeats }) => {
    totalSeats.forEach((_, classType) => {
      if (!reachableFrom[classType]) {
        reachableFrom[classType] = stations.map(() => new Set());
        edgesInto[classType] = stations.map(() => new Map());
      }
      for (let i = 0; i < stops.length; i += 1) {
        if (stops[i].departure === null) continue;
        for (let j = i + 1; j < stops.length; j += 1) {
          const from = stops[i].station;
          const to = stops[j].station;
          reachableFrom[classType][from].add(to);
          const fare = stops[j].fares[classType] - stops[i].fares[classType];
          const time = stops[j].arrival - stops[i].departure;
          const best = edgesInto[classType][to].get(from);
          if (!best) edgesInto[classType][to].set(from, { from, fare, time });
          else {
            best.fare = Math.min(best.fare, fare);
            best.time = Math.min(best.time, time);
          }
        }
      }
    });
  });
  Object.keys(reachableFrom).forEach((classType) => {
    reachableFrom[classType] = reachableFrom[classType].map((set) => [...set]);
    edgesInto[classType] = edgesInto[classType].map((map) => [...map.values()]);
  });

  return { stations, byName, byCity, patterns, reachableFrom, edgesInto };
};

// A place typed by a passenger: a city ("Bengaluru": all its stations) or one station
// ("Yesvantpur Jn"). The city wins when a name is both (e.g. "Delhi").
const resolvePlace = (timetable, text) => {
  if (typeof text !== 'string' || !text.trim()) return null;
  const city = timetable.byCity.get(key(text));
  if (city) return { kind: 'city', name: city[0].city, stations: city.map((s) => s.id) };
  const station = timetable.byName.get(key(text));
  if (station) return { kind: 'station', name: station.name, stations: [station.id] };
  return null;
};

// BFS backwards over the station graph: for every station, the fewest trains needed to reach
// any target station, ignoring timetables. It never overestimates (the real timetable can only
// need more trains), so the search may drop any partial journey that cannot finish within the
// allowed number of trains, without ever losing a valid journey.
const trainsToTargets = (timetable, targets, classType) => {
  const { stations } = timetable;
  const reachableFrom = timetable.reachableFrom[classType] || [];
  const reachableTo = stations.map(() => []);
  reachableFrom.forEach((list, from) => list.forEach((to) => reachableTo[to].push(from)));

  const hops = new Array(stations.length).fill(Infinity);
  let frontier = [...targets];
  frontier.forEach((id) => {
    hops[id] = 0;
  });
  for (let depth = 1; frontier.length > 0; depth += 1) {
    const next = [];
    frontier.forEach((id) => {
      reachableTo[id].forEach((from) => {
        if (hops[from] === Infinity) {
          hops[from] = depth;
          next.push(from);
        }
      });
    });
    frontier = next;
  }
  return hops;
};

// Reverse Dijkstra over the station graph: for every station, the lowest possible remaining
// fare and the shortest possible remaining ride time to any target, ignoring timetables,
// waits and transfer times. Both are lower bounds (a real journey can only cost more), which
// is what lets A* use them without ever losing the best journey.
const lowerBoundsToTargets = (timetable, targets, classType) => {
  const into = (timetable.edgesInto && timetable.edgesInto[classType]) || [];
  const run = (weight) => {
    const best = new Array(timetable.stations.length).fill(Infinity);
    const heap = new MinHeap((a, b) => a.value - b.value);
    targets.forEach((id) => {
      best[id] = 0;
      heap.push({ id, value: 0 });
    });
    while (heap.size > 0) {
      const { id, value } = heap.pop();
      if (value > best[id]) continue;
      (into[id] || []).forEach((edge) => {
        // Stored routes always have positive fares and ride times (validateStops); the clamp
        // only guarantees this loop ends even on data that was never validated.
        const candidate = value + Math.max(0, edge[weight]);
        if (candidate < best[edge.from]) {
          best[edge.from] = candidate;
          heap.push({ id: edge.from, value: candidate });
        }
      });
    }
    return best;
  };
  return { fare: run('fare'), time: run('time') };
};

// The first index whose element is >= value in an array sorted by .time.
const lowerBound = (events, value) => {
  let lo = 0;
  let hi = events.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (events[mid].time < value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
};

// Every run of a train with this class that can matter for a journey starting on `date` and
// lasting at most maxDurationMinutes. A train that left its origin a day or two earlier can
// still be boarded on the journey date, so earlier run dates are included too; running days
// always refer to the day a run leaves its FIRST stop.
const buildSearchNetwork = (timetable, { date, classType, maxDurationMinutes }) => {
  const journeyDate = toJourneyDate(date);
  const horizon = DAY + maxDurationMinutes; // the last minute any journey can still be travelling
  const departures = timetable.stations.map(() => []);
  const runs = [];

  timetable.patterns.forEach((pattern) => {
    const totalSeats = pattern.totalSeats.get(classType);
    if (totalSeats === undefined) return; // this train has no such class
    const first = pattern.stops[0];
    const last = pattern.stops[pattern.stops.length - 1];

    for (let dayShift = -pattern.spanDays; dayShift * DAY <= horizon; dayShift += 1) {
      const runDate = addDays(journeyDate, dayShift);
      if (!pattern.runningDays.has(getWeekday(runDate))) continue;
      const base = dayShift * DAY;
      if (base + last.arrival < 0 || base + first.departure > horizon) continue;

      const run = { key: `${pattern.trainId}@${formatJourneyDate(runDate)}`, pattern, runDate: formatJourneyDate(runDate), base, totalSeats };
      runs.push(run);
      pattern.stops.forEach((stop, index) => {
        if (stop.departure === null) return;
        const time = base + stop.departure;
        if (time >= 0 && time <= horizon) departures[stop.station].push({ run, stop: index, time });
      });
    }
  });

  departures.forEach((list) => list.sort((a, b) => a.time - b.time));
  return { date, classType, horizon, runs, departures, eventCount: departures.reduce((n, l) => n + l.length, 0) };
};

module.exports = {
  DAY,
  compileTimetable,
  resolvePlace,
  trainsToTargets,
  lowerBoundsToTargets,
  buildSearchNetwork,
  lowerBound,
};
