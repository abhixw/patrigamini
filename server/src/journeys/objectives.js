// What "best" means for each search mode. Every objective is a cost tuple compared
// lexicographically (first element first, later elements break ties).
//
// Each tuple only ever grows as a journey is extended (fares add up, time moves forward,
// trains are added), which is what makes Dijkstra's "first time the destination comes out
// of the queue is the best" rule valid for all of them.
//
// Label fields used: fare (per passenger, so far), time (minutes after midnight of the
// journey date), firstDeparture (when the first train leaves; null before boarding),
// rides (trains used so far; changes = rides - 1).

const elapsed = (label) => (label.firstDeparture === null ? 0 : label.time - label.firstDeparture);

const OBJECTIVES = {
  // Lowest total fare; then the earliest arrival; then fewer trains.
  CHEAPEST: (label) => [label.fare, label.time, label.rides],
  // Shortest time from the first departure to the final arrival, waiting included;
  // then fewer trains; then the lower fare.
  FASTEST: (label) => [elapsed(label), label.rides, label.fare],
  // Fewest trains; then the shortest elapsed time; then the lower fare.
  FEWEST_CHANGES: (label) => [label.rides, elapsed(label), label.fare],
};

const compareCost = (a, b) => {
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return 0;
};

// BALANCED is not a search: it ranks the journeys the three searches found.
// Each measure is first rescaled to 0..1 within that set of journeys (0 = the best of them,
// 1 = the worst), so rupees, minutes and counts can be weighed together without one unit
// swamping the others. A lower score is better. Because of the rescaling, a score only
// compares journeys of the same search; it is not an absolute rating.
const BALANCED_WEIGHTS = { fare: 0.4, duration: 0.35, changes: 0.15, wait: 0.1 };

const MEASURES = {
  fare: (j) => j.fare,
  duration: (j) => j.durationMinutes,
  changes: (j) => j.changes,
  wait: (j) => j.totalWaitMinutes,
};

// a is at least as good as b on every measure and better on at least one.
const paretoDominates = (a, b) => {
  const values = Object.values(MEASURES);
  return values.every((m) => m(a) <= m(b)) && values.some((m) => m(a) < m(b));
};

// Returns the journeys ordered for BALANCED: those no other journey beats on every measure
// (the Pareto set) first, each group by score. Adds balancedScore and paretoOptimal.
const rankBalanced = (journeys) => {
  if (journeys.length === 0) return [];
  const ranges = Object.fromEntries(
    Object.entries(MEASURES).map(([name, measure]) => {
      const values = journeys.map(measure);
      return [name, { min: Math.min(...values), max: Math.max(...values) }];
    })
  );
  const scale = (name, value) => {
    const { min, max } = ranges[name];
    return max === min ? 0 : (value - min) / (max - min);
  };

  return journeys
    .map((journey) => ({
      ...journey,
      paretoOptimal: !journeys.some((other) => other !== journey && paretoDominates(other, journey)),
      balancedScore: Number(
        Object.entries(BALANCED_WEIGHTS)
          .reduce((sum, [name, weight]) => sum + weight * scale(name, MEASURES[name](journey)), 0)
          .toFixed(4)
      ),
    }))
    .sort(
      (a, b) =>
        Number(b.paretoOptimal) - Number(a.paretoOptimal) ||
        a.balancedScore - b.balancedScore ||
        a.departure - b.departure
    );
};

module.exports = { OBJECTIVES, BALANCED_WEIGHTS, compareCost, rankBalanced, paretoDominates };
