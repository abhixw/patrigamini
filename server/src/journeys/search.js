// Time-dependent journey search over the network from network.js.
//
// THE GRAPH. A journey is a path through three kinds of nodes:
//   START                    nowhere yet; can board any train leaving an origin station on the
//                            journey date
//   ON_BOARD (run, i)        on train run `run` as it leaves its stop i
//   AT_STATION (station, t)  standing at a station at time t, having just got off
// and three kinds of edges:
//   board  START or AT_STATION -> ON_BOARD: only at the SAME station, only a departure at least
//          the transfer time after arriving (the larger of the station's own minimum and the
//          passenger's), and no later than the maximum wait. Train A arriving 10:00 and train B
//          leaving 09:30 is therefore never a connection.
//   stay   ON_BOARD (run, i) -> ON_BOARD (run, i+1): ride one leg and stay on
//   alight ON_BOARD (run, i) -> AT_STATION: ride one leg and get off at stop i+1
// "stay" and "alight" are the consecutive-stop edges of the train: each one pays that leg's
// fare and needs that leg's seats. Every edge moves time forward, so the graph has no cycles.
//
// LABELS. A label is one partial journey arriving at a node, with what it has used so far:
// fare, number of trains (rides), first departure, total waiting, and the run it last left.
// The constraints (budget, number of changes, maximum wait, maximum duration, seats, transfer
// time) are applied while the edges are generated, so a journey that breaks one is never built.
// Stepping straight back onto the run you just left is not an edge (staying on is the same
// trip). Re-joining a run later IS allowed: getting off before a sold-out stretch, taking
// another train, and boarding the first one again further on is a real way to travel.
//
// A journey that comes back to a station it already passed through is never better than the
// same journey without the loop, so it is not ruled out during the search (doing that would
// make partial journeys with different histories incomparable and the search explode); such
// journeys are simply skipped when results are collected (see yen).

const MinHeap = require('./heap');
const { DAY, lowerBound } = require('./network');
const { OBJECTIVES, compareCost } = require('./objectives');

const START = 'START';
const ON_BOARD = 'ON_BOARD';
const AT_STATION = 'AT_STATION';

let sequence = 0; // creation order: makes ties come out of the queue deterministically

const makeLabel = (fields) => ({ seq: (sequence += 1), ...fields });

const startLabel = () =>
  makeLabel({
    kind: START,
    edge: null,
    prev: null,
    station: null,
    time: -Infinity,
    fare: 0,
    rides: 0,
    firstDeparture: null,
    wait: 0,
    lastRun: null,
  });

const isTarget = (ctx, label) => label.kind === AT_STATION && ctx.targets.has(label.station);

// Seats free on one leg of a run: the counter from the database, or every seat if this run has
// no counter yet (nobody has booked it).
const legSeats = (ctx, run, leg) => {
  const legs = ctx.seatsFor(run);
  return legs ? legs[leg] : run.totalSeats;
};

const board = (ctx, from, { run, stop, time }) => {
  const { query } = ctx;
  if (from.lastRun === run.key || from.rides + 1 > ctx.maxRides) return null;
  const firstDeparture = from.firstDeparture ?? time;
  if (time - firstDeparture > query.maxDurationMinutes) return null;
  const station = run.pattern.stops[stop].station;
  return makeLabel({
    kind: ON_BOARD,
    edge: `b|${run.key}|${stop}`,
    prev: from,
    run,
    stop,
    station,
    time,
    fare: from.fare,
    rides: from.rides + 1,
    firstDeparture,
    wait: from.kind === AT_STATION ? from.wait + (time - from.time) : from.wait,
    lastRun: null,
  });
};

// Riding leg i of the run: get off at stop i+1, or stay on past it.
const rideLeg = (ctx, label) => {
  const { query } = ctx;
  const { run, stop: i } = label;
  const { stops } = run.pattern;
  const next = stops[i + 1];
  if (query.onlyAvailable && legSeats(ctx, run, i) < query.passengers) return [];

  const fare = label.fare + next.fares[query.classType] - stops[i].fares[query.classType];
  if (query.maxBudget !== null && fare > query.maxBudget) return [];
  const arrival = run.base + next.arrival;
  if (arrival - label.firstDeparture > query.maxDurationMinutes) return [];

  const shared = { prev: label, run, fare, rides: label.rides, firstDeparture: label.firstDeparture, wait: label.wait };
  const result = [
    makeLabel({
      ...shared,
      kind: AT_STATION,
      edge: `a|${run.key}|${i + 1}`,
      stop: i + 1,
      station: next.station,
      time: arrival,
      lastRun: run.key,
    }),
  ];
  if (next.departure !== null) {
    result.push(
      makeLabel({
        ...shared,
        kind: ON_BOARD,
        edge: `s|${run.key}|${i + 1}`,
        stop: i + 1,
        station: next.station,
        time: run.base + next.departure,
        lastRun: null,
      })
    );
  }
  return result;
};

// The departures a passenger standing at `station` from `time` can catch.
const catchable = (ctx, station, time) => {
  const { query, timetable, network } = ctx;
  const buffer = Math.max(timetable.stations[station].minTransferMinutes, query.minTransferMinutes);
  const events = network.departures[station];
  const result = [];
  for (let i = lowerBound(events, time + buffer); i < events.length; i += 1) {
    if (events[i].time > time + query.maxWaitMinutes) break;
    result.push(events[i]);
  }
  return result;
};

// All labels one edge further on. A journey ends when it reaches a destination station.
const expand = (ctx, label) => {
  if (label.kind === ON_BOARD) return rideLeg(ctx, label);
  if (isTarget(ctx, label)) return [];
  const result = [];
  const boardAll = (events) =>
    events.forEach((event) => {
      const next = board(ctx, label, event);
      if (next) result.push(next);
    });
  if (label.kind === START) {
    ctx.origins.forEach((station) => {
      const events = ctx.network.departures[station];
      boardAll(events.slice(0, lowerBound(events, DAY))); // leaving on the journey date itself
    });
  } else {
    boardAll(catchable(ctx, label.station, label.time));
  }
  return result;
};

// --- Pruning -----------------------------------------------------------------------------

// A* estimates: lower bounds on what a label still has to pay to reach a destination.
// At a station they come from the timetable-free station graph (ctx.lower: reverse Dijkstra on
// fares and on ride times; ctx.hops: BFS on the number of trains). On board, the passenger can
// get off at any later stop of this run, so the bound is the best over those stops; computed
// once per train pattern per search. None of them ever overestimates, and each grows by at
// least the cost of every edge, so the search with them returns exactly what plain Dijkstra
// returns, after exploring far fewer partial journeys.
const onBoardEstimates = (ctx, pattern) => {
  let estimates = ctx.boardEstimates.get(pattern);
  if (estimates) return estimates;
  const { stops } = pattern;
  const { classType } = ctx.query;
  const fare = [];
  const time = [];
  const rides = [];
  let bestFare = Infinity;
  let bestTime = Infinity;
  let bestRides = Infinity;
  for (let i = stops.length - 2; i >= 0; i -= 1) {
    const next = stops[i + 1];
    bestFare = Math.min(bestFare, next.fares[classType] + ctx.lower.fare[next.station]);
    bestTime = Math.min(bestTime, next.arrival + ctx.lower.time[next.station]);
    bestRides = Math.min(bestRides, ctx.hops[next.station]);
    fare[i] = bestFare - stops[i].fares[classType];
    time[i] = bestTime - stops[i].departure;
    rides[i] = bestRides; // trains still needed after this one
  }
  estimates = { fare, time, rides };
  ctx.boardEstimates.set(pattern, estimates);
  return estimates;
};

const estimate = (ctx, label) => {
  if (label.kind === AT_STATION) {
    return { fare: ctx.lower.fare[label.station], time: ctx.lower.time[label.station], rides: ctx.hops[label.station] };
  }
  if (label.kind === ON_BOARD) {
    const e = onBoardEstimates(ctx, label.run.pattern);
    return { fare: e.fare[label.stop], time: e.time[label.stop], rides: e.rides[label.stop] };
  }
  return { fare: 0, time: 0, rides: 0 };
};

// The label as if it reached a destination at the estimated lowest cost.
const projected = (label, est) => ({
  fare: label.fare + est.fare,
  time: label.time + est.time,
  rides: label.rides + est.rides,
  firstDeparture: label.firstDeparture,
});

// True if even the most optimistic finish breaks a limit (or no destination is reachable).
const cannotFinish = (ctx, label, est) => {
  const { query } = ctx;
  if (!Number.isFinite(est.fare)) return true;
  if (label.rides + est.rides > ctx.maxRides) return true;
  if (query.maxBudget !== null && label.fare + est.fare > query.maxBudget) return true;
  return label.firstDeparture !== null && label.time + est.time - label.firstDeparture > query.maxDurationMinutes;
};

// a dominates b (both at the same node) when every way b can continue is also open to a, at the
// same or better cost for every objective: no more fare, no more trains, a first departure no
// earlier (so less elapsed time), and the same run just left (the one run it may not re-board
// on the spot). The last condition is conservative: staying on that run is always at least as
// good as getting off and back on, so it could be dropped in plain searches; it is kept so a
// Yen spur search, which may have the "stay on" edge banned, never loses a journey.
const dominates = (a, b) =>
  a.fare <= b.fare &&
  a.rides <= b.rides &&
  (a.firstDeparture ?? Infinity) >= (b.firstDeparture ?? Infinity) &&
  a.lastRun === b.lastRun;

const nodeKey = (label) =>
  label.kind === ON_BOARD ? `o|${label.run.key}|${label.stop}` : `t|${label.station}|${label.time}`;

// --- Dijkstra ----------------------------------------------------------------------------

// Label-setting Dijkstra, ordered A*-style by cost so far plus the estimate (see above).
// Labels leave the queue in cost order, so the first one at a
// destination is the best journey for that objective (costs never decrease along an edge).
// Because of the constraints, one label per node is not enough (a cheaper partial journey may
// have used up its changes); a node keeps every label no other label there dominates.
//
// from:   the labels to start from (START, or a Yen spur node)
// banned: edges that may not be taken as the first step from `from` (Yen)
// bound:  skip labels whose most optimistic finish costs more than this (a journey known to be
//         feasible already costs this)
const dijkstra = (ctx, objective, { from = [startLabel()], banned = null, bound = null } = {}) => {
  const cost = OBJECTIVES[objective];
  const { stats } = ctx;
  const heap = new MinHeap((a, b) => compareCost(a.cost, b.cost) || a.seq - b.seq);
  const buckets = new Map();
  const dead = new WeakSet();
  const sources = new Set(from);

  from.forEach((label) =>
    heap.push({ ...label, cost: cost(projected(label, estimate(ctx, label))), seq: label.seq, original: label })
  );

  while (heap.size > 0) {
    const entry = heap.pop();
    if (dead.has(entry)) continue;
    const label = entry.original || entry;
    stats.labelsExplored += 1;
    if (isTarget(ctx, label)) return label;

    for (const next of expand(ctx, label)) {
      stats.labelsCreated += 1;
      if (banned && sources.has(label) && banned.has(next.edge)) continue;
      const est = estimate(ctx, next);
      if (cannotFinish(ctx, next, est)) {
        stats.prunedByEstimate += 1;
        continue;
      }
      next.cost = cost(projected(next, est));
      if (bound && compareCost(next.cost, bound) > 0) {
        stats.prunedByBound += 1;
        continue;
      }
      const key = nodeKey(next);
      const bucket = buckets.get(key) || [];
      if (bucket.some((other) => !dead.has(other) && dominates(other, next))) {
        stats.prunedDominated += 1;
        continue;
      }
      bucket.forEach((other) => {
        if (dominates(next, other)) dead.add(other);
      });
      bucket.push(next);
      buckets.set(key, bucket);
      heap.push(next);
    }
  }
  return null;
};

// --- Greedy ------------------------------------------------------------------------------

// Every way to take ONE more train from this label: board, then get off at any later stop.
const nextTrains = (ctx, label) => {
  const result = [];
  const stack = expand(ctx, label);
  while (stack.length > 0) {
    const next = stack.pop();
    if (next.kind === AT_STATION) result.push(next);
    else stack.push(...expand(ctx, next));
  }
  return result;
};

// Greedy: from where you are, take the one train ride that brings you closest to the
// destination (fewest trains still needed, by the BFS), the best ride by the objective among
// those; repeat. It never reconsiders a choice, so it is fast but can miss the optimum or reach
// a dead end even when a journey exists. It is used only to get a feasible journey early whose
// cost then bounds the exact search, never as an answer.
const greedy = (ctx, objective) => {
  const cost = OBJECTIVES[objective];
  let current = startLabel();
  let needed = Math.min(...[...ctx.origins].map((s) => ctx.hops[s]));
  for (let step = 0; step < ctx.maxRides; step += 1) {
    let best = null;
    let bestKey = null;
    nextTrains(ctx, current).forEach((option) => {
      const optionNeeded = ctx.hops[option.station];
      if (optionNeeded >= needed) return; // must get closer
      const optionKey = [optionNeeded, ...cost(option)];
      if (!best || compareCost(optionKey, bestKey) < 0) {
        best = option;
        bestKey = optionKey;
      }
    });
    if (!best) return null;
    if (isTarget(ctx, best)) return best;
    current = best;
    needed = ctx.hops[best.station];
  }
  return null;
};

// --- Journeys as paths ---------------------------------------------------------------------

const chainOf = (label) => {
  const chain = [];
  for (let l = label; l; l = l.prev) chain.push(l);
  return chain.reverse();
};

// The edges of a journey, and the train runs it uses (two journeys on the same trains that
// only change at a different station count as the same train combination).
const edgeSignature = (label) => chainOf(label).slice(1).map((l) => l.edge).join(' ');
const runSequence = (label) =>
  chainOf(label)
    .filter((l) => l.edge && l.edge.startsWith('b|'))
    .map((l) => l.run.key)
    .join(' > ');

// True if the journey gets on or off at the same station twice (it goes round in a loop).
const isLoop = (label) => {
  const stations = chainOf(label)
    .filter((l) => (l.edge && l.edge.startsWith('b|') && !l.prev.edge) || l.kind === AT_STATION)
    .map((l) => l.station);
  return new Set(stations).size !== stations.length;
};

// --- Yen's K shortest paths ----------------------------------------------------------------

// Yen's algorithm on the time-dependent graph. Path 1 is the Dijkstra optimum. For path k+1,
// every node of path k is tried as a "spur node": the path up to it (the root) is kept, the
// edges that earlier paths with the same root took next are banned, and Dijkstra finds the
// best way on from the spur node. The best of all these candidates is the next path.
//
// Why this is valid with timetables: a label at the spur node carries the root's exact state
// (time, fare, trains used, first departure, run just left). From a given time at a given node, which
// trains can be caught does not depend on how you got there, so the spur search is an
// ordinary search from that state. And as the graph has no cycles, every path is loopless.
//
// Paths are produced in cost order. A path that loops back to a station, or uses the same train
// runs as an earlier result (only changing at another station), is kept for generating spurs
// but not returned. As every non-looping path comes out in order, skipping the others still
// gives exactly the best non-looping journeys.
const ITERATIONS_PER_RESULT = 6; // safety cap on work; reported in stats when reached

const yen = (ctx, objective, k) => {
  const cost = OBJECTIVES[objective];
  const first = dijkstra(ctx, objective, { bound: ctx.bounds[objective] });
  if (!first) return [];

  const accepted = [first];
  const results = [];
  const resultRuns = new Set();
  const collect = (label) => {
    const runs = runSequence(label);
    if (resultRuns.has(runs) || isLoop(label)) return;
    resultRuns.add(runs);
    results.push(label);
  };
  collect(first);
  const candidates = new MinHeap((a, b) => compareCost(cost(a), cost(b)) || a.seq - b.seq);
  const seen = new Set([edgeSignature(first)]);
  const chains = new Map([[first, chainOf(first)]]);

  // Once the candidates already hold enough NEW train combinations to finish, a spur costing
  // more than the last one needed can never be returned: use it as the bound.
  const candidateBound = () => {
    const missing = k - results.length;
    const bestByRuns = new Map();
    candidates.items.forEach((label) => {
      const runs = runSequence(label);
      if (resultRuns.has(runs) || isLoop(label)) return;
      const c = cost(label);
      if (!bestByRuns.has(runs) || compareCost(c, bestByRuns.get(runs)) < 0) bestByRuns.set(runs, c);
    });
    if (bestByRuns.size < missing) return null;
    return [...bestByRuns.values()].sort(compareCost)[missing - 1];
  };

  for (let iteration = 0; results.length < k; iteration += 1) {
    if (iteration >= k * ITERATIONS_PER_RESULT) {
      ctx.stats.yenCapped = true;
      break;
    }
    const chain = chains.get(accepted[accepted.length - 1]);

    for (let r = 0; r < chain.length - 1; r += 1) {
      const banned = new Set();
      accepted.forEach((path) => {
        const pathChain = chains.get(path);
        if (pathChain.length > r + 1 && pathChain.slice(1, r + 1).every((l, i) => l.edge === chain[i + 1].edge)) {
          banned.add(pathChain[r + 1].edge);
        }
      });
      ctx.stats.spurSearches += 1;
      const spur = dijkstra(ctx, objective, { from: [chain[r]], banned, bound: candidateBound() });
      if (spur) {
        const signature = edgeSignature(spur);
        if (!seen.has(signature)) {
          seen.add(signature);
          candidates.push(spur);
        }
      }
    }

    const next = candidates.pop();
    if (!next) break;
    accepted.push(next);
    chains.set(next, chainOf(next));
    collect(next);
  }
  return results;
};

// --- Exhaustive enumeration (reference) ----------------------------------------------------

// Every journey the rules allow, by brute force, with no pruning except the rules themselves.
// Exponential: only for small networks. The tests use it as ground truth for the searches
// above, and the direct-train list uses it with one train.
const enumerateJourneys = (ctx) => {
  const found = [];
  const stack = [startLabel()];
  while (stack.length > 0) {
    const label = stack.pop();
    if (isTarget(ctx, label)) {
      if (!isLoop(label)) found.push(label);
    } else stack.push(...expand(ctx, label));
  }
  return found;
};

module.exports = {
  START,
  ON_BOARD,
  AT_STATION,
  startLabel,
  expand,
  dijkstra,
  greedy,
  yen,
  enumerateJourneys,
  chainOf,
  edgeSignature,
  runSequence,
  isLoop,
  legSeats,
};
