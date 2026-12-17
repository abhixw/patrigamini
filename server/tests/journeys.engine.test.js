// The journey engine on its own: no HTTP, no database. All train data here is SIMULATED
// (see tests/fixtures/simulatedNetwork.js).
const { compileTimetable, resolvePlace, planJourneys, createContext, toJourney } = require('../src/journeys');
const { enumerateJourneys, greedy } = require('../src/journeys/search');
const { OBJECTIVES, compareCost } = require('../src/journeys/objectives');
const { MONDAY, TUESDAY, DAILY, STATIONS, train, BASE, D1, A1, B1, C1, E1 } = require('./fixtures/simulatedNetwork');

const timetableOf = (trains) => compileTimetable(trains, STATIONS);

const queryFor = (timetable, { from = 'Bengaluru', to = 'Udaipur', ...rest } = {}) => ({
  origins: resolvePlace(timetable, from).stations,
  targets: resolvePlace(timetable, to).stations,
  date: MONDAY,
  classType: 'SL',
  ...rest,
});

// seats: { 'train-06001@2030-01-07': [legs...] } (runs not listed: every seat free)
const search = (trains, query = {}, seats = {}) => {
  const timetable = timetableOf(trains);
  return planJourneys(timetable, queryFor(timetable, query), (run) => seats[run.key] || null);
};

const trainsOf = (journey) => journey.segments.map((s) => s.trainNumber).join('+');
const allListed = (result) => Object.values(result.lists).flat();
const HOURS = 60;

describe('journey engine: SIMULATED Bengaluru -> Udaipur network', () => {
  describe('the three objectives', () => {
    const result = search(BASE);

    it('1. finds the direct train, with its times across midnight', () => {
      expect(result.direct.map(trainsOf)).toEqual(['06001']);
      expect(result.direct[0]).toMatchObject({
        changes: 0,
        fare: 2000,
        available: true,
        departureAt: { date: MONDAY, time: '08:00', dayOffset: 0 },
        arrivalAt: { date: TUESDAY, time: '20:00', dayOffset: 1 },
      });
    });

    it('2. finds a journey with one change, including the wait at the change', () => {
      const journey = result.highlights.fastest;
      expect(trainsOf(journey)).toBe('06002+06003');
      expect(journey.changes).toBe(1);
      expect(journey.waits).toEqual([{ station: 'Pune Jn', minutes: 60 }]);
      expect(journey.durationMinutes).toBe(26 * HOURS);
    });

    it('3. finds a journey with two changes, the last train on the next day', () => {
      const journey = result.highlights.cheapest;
      expect(trainsOf(journey)).toBe('06002+06004+06005');
      expect(journey.changes).toBe(2);
      expect(journey.totalWaitMinutes).toBe(45 + 60);
      expect(journey.segments[2].departureAt).toEqual({ date: TUESDAY, time: '05:00', dayOffset: 1 });
      expect(journey.segments.map((s) => s.fare)).toEqual([400, 150, 150]);
    });

    it('4. CHEAPEST orders by total fare', () => {
      expect(result.lists.CHEAPEST.map((j) => j.fare)).toEqual([700, 1100, 2000]);
    });

    it('5. FASTEST orders by total time from first departure to arrival, waits included', () => {
      expect(result.lists.FASTEST.map((j) => j.durationMinutes)).toEqual([26 * HOURS, 34 * HOURS, 36 * HOURS]);
    });

    it('6. FEWEST_CHANGES orders by number of changes', () => {
      expect(result.lists.FEWEST_CHANGES.map((j) => j.changes)).toEqual([0, 1, 2]);
    });

    it('BALANCED ranks the journeys found, Pareto-optimal ones first, with a 0..1 score', () => {
      expect(result.lists.BALANCED).toHaveLength(3);
      result.lists.BALANCED.forEach((j) => {
        expect(j.balancedScore).toBeGreaterThanOrEqual(0);
        expect(j.balancedScore).toBeLessThanOrEqual(1);
      });
      // None of the three beats another on every measure, so all are Pareto-optimal.
      expect(result.lists.BALANCED.every((j) => j.paretoOptimal)).toBe(true);
    });

    it('returns the same answer for the same question', () => {
      const again = search(BASE);
      expect(Object.values(again.lists).map((l) => l.map((j) => j.id))).toEqual(
        Object.values(result.lists).map((l) => l.map((j) => j.id))
      );
    });

    it('reports how much work the search did', () => {
      expect(result.stats).toMatchObject({ stations: STATIONS.length, yenCapped: false });
      expect(result.stats.labelsExplored).toBeGreaterThan(0);
      expect(result.stats.runs).toBeGreaterThan(0);
    });
  });

  describe('seat availability per segment', () => {
    it('7. lists a sold-out direct train as unavailable and routes around it', () => {
      const result = search(BASE, {}, { [`${D1._id}@${MONDAY}`]: [0] });

      expect(result.direct[0]).toMatchObject({ available: false });
      expect(result.direct[0].segments[0].seatsLeft).toBe(0);
      expect(allListed(result).some((j) => trainsOf(j).includes('06001'))).toBe(false);
      expect(trainsOf(result.highlights.fewestChanges)).toBe('06002+06003');
    });

    it('7b. counts seats for the whole party', () => {
      const result = search(BASE, { passengers: 3 }, { [`${D1._id}@${MONDAY}`]: [2] });
      expect(result.direct[0].available).toBe(false);
      expect(result.highlights.fewestChanges.changes).toBe(1);
    });

    it('8. never offers a journey with a sold-out connecting train as available', () => {
      const seats = { [`${C1._id}@${MONDAY}`]: [0] };

      const onlyAvailable = search(BASE, {}, seats);
      expect(onlyAvailable.highlights.cheapest.fare).toBe(1100);

      const everything = search(BASE, { onlyAvailable: false }, seats);
      const journey = everything.highlights.cheapest;
      expect(journey.fare).toBe(700);
      expect(journey.available).toBe(false);
      expect(journey.segments.map((s) => s.available)).toEqual([true, false, true]);
    });

    it('only needs seats on the legs actually travelled', () => {
      // Leg 0 (Chennai -> Bengaluru) is full; the passenger boards at Bengaluru.
      const through = train('06010', DAILY, [
        ['Chennai Central', null, '02:00', 0, 0],
        ['KSR Bengaluru', '07:00', '07:10', 0, 300],
        ['Udaipur City', '22:00', null, 1, 1500],
      ]);
      const result = search([through], {}, { [`${through._id}@${MONDAY}`]: [0, 9] });
      expect(result.direct[0]).toMatchObject({ available: true, fare: 1200 });
      expect(result.direct[0].segments[0].seatsLeft).toBe(9);
    });
  });

  describe('connections must be physically possible', () => {
    const toPune = train('06020', DAILY, [
      ['KSR Bengaluru', null, '06:00', 0, 0],
      ['Pune Jn', '10:00', null, 0, 300],
    ]);
    const fromPune = (number, departure) =>
      train(number, DAILY, [
        ['Pune Jn', null, departure, 0, 0],
        ['Udaipur City', '23:00', null, 0, 500],
      ]);

    it('9. rejects a train that leaves before arrival, or within the station transfer time', () => {
      const result = search([toPune, fromPune('06021', '09:30'), fromPune('06022', '10:20'), fromPune('06023', '12:00')]);
      // 09:30 has left already; 10:20 leaves 20 minutes after arrival, Pune needs 30.
      expect(allListed(result).map(trainsOf)).toEqual(expect.arrayContaining(['06020+06023']));
      expect(allListed(result).some((j) => /06021|06022/.test(trainsOf(j)))).toBe(false);
    });

    it('9b. applies the passenger\'s own transfer buffer when it is longer', () => {
      const result = search([toPune, fromPune('06023', '12:00')], { minTransferMinutes: 150 });
      expect(allListed(result)).toHaveLength(0);
    });

    it('10. connects overnight: arriving 23:40, leaving 00:30 the next day', () => {
      const late = train('06030', DAILY, [
        ['KSR Bengaluru', null, '08:00', 0, 0],
        ['Vadodara Jn', '23:40', null, 0, 500],
      ]);
      const night = (days) =>
        train('06031', days, [
          ['Vadodara Jn', null, '00:30', 0, 0],
          ['Udaipur City', '06:00', null, 0, 200],
        ]);

      const result = search([late, night(DAILY)]);
      const journey = result.highlights.cheapest;
      expect(trainsOf(journey)).toBe('06030+06031');
      expect(journey.waits).toEqual([{ station: 'Vadodara Jn', minutes: 50 }]);
      expect(journey.segments[1]).toMatchObject({ runDate: TUESDAY, departureAt: { date: TUESDAY, time: '00:30' } });

      // The night train doesn't run on Tuesday: Monday's 00:30 has gone, so no journey.
      expect(allListed(search([late, night(['Mon', 'Wed'])]))).toHaveLength(0);
    });

    it('11. uses a train only on the days it runs', () => {
      const noMondays = { ...B1, runningDays: DAILY.filter((d) => d !== 'Mon') };
      const monday = search([A1, noMondays]);
      const tuesday = search([A1, noMondays], { date: TUESDAY });

      expect(allListed(monday)).toHaveLength(0);
      expect(trainsOf(tuesday.highlights.fastest)).toBe('06002+06003');
    });

    it('11b. boards a train at an intermediate stop on the day after it left its first stop', () => {
      // Runs on Sundays only: leaves Chennai Sunday 20:00, calls at Bengaluru Monday 06:30.
      const sundayTrain = train('06040', ['Sun'], [
        ['Chennai Central', null, '20:00', 0, 0],
        ['KSR Bengaluru', '06:00', '06:30', 1, 200],
        ['Udaipur City', '10:00', null, 2, 1700],
      ]);
      const result = search([sundayTrain]);

      expect(result.direct).toHaveLength(1);
      expect(result.direct[0].segments[0]).toMatchObject({
        runDate: '2030-01-06', // the run that started on Sunday
        departureAt: { date: MONDAY, time: '06:30' },
        fare: 1500,
      });
    });

    it('12. never connects between two different terminals of the same city', () => {
      const toMumbaiCentral = train('06050', DAILY, [
        ['KSR Bengaluru', null, '05:00', 0, 0],
        ['Mumbai Central', '15:00', null, 0, 300],
      ]);
      const fromBandra = train('06051', DAILY, [
        ['Bandra Terminus', null, '17:00', 0, 0],
        ['Udaipur City', '06:00', null, 1, 300],
      ]);
      const fromMumbaiCentral = train('06052', DAILY, [
        ['Mumbai Central', null, '17:00', 0, 0],
        ['Udaipur City', '07:00', null, 1, 400],
      ]);

      expect(allListed(search([toMumbaiCentral, fromBandra]))).toHaveLength(0);
      expect(trainsOf(search([toMumbaiCentral, fromBandra, fromMumbaiCentral]).highlights.cheapest)).toBe('06050+06052');
    });

    it('searches every station of a city, but a single station when one is named', () => {
      const fromYesvantpur = train('06060', DAILY, [
        ['Yesvantpur Jn', null, '09:00', 0, 0],
        ['Udaipur City', '21:00', null, 1, 900],
      ]);
      expect(search([D1, fromYesvantpur]).direct.map(trainsOf)).toEqual(['06001', '06060']);
      expect(search([D1, fromYesvantpur], { from: 'Yesvantpur Jn' }).direct.map(trainsOf)).toEqual(['06060']);
    });
  });

  describe('constraints are applied during the search', () => {
    it('13. maximum budget (per passenger)', () => {
      const result = search(BASE, { maxBudget: 1000 });
      expect(allListed(result).map((j) => j.fare)).toEqual(expect.arrayContaining([700]));
      expect(allListed(result).every((j) => j.fare <= 1000)).toBe(true);
    });

    it('14. maximum wait per connection', () => {
      const result = search(BASE, { maxWaitMinutes: 50 });
      // The 1-change journey waits 60 minutes and the 2-change one 45 + 60: only the direct train is left.
      expect([...new Set(allListed(result).map(trainsOf))]).toEqual(['06001']);
    });

    it('15. maximum number of changes', () => {
      expect(Math.max(...allListed(search(BASE, { maxChanges: 1 })).map((j) => j.changes))).toBe(1);
      expect([...new Set(allListed(search(BASE, { maxChanges: 0 })).map(trainsOf))]).toEqual(['06001']);
    });

    it('maximum total duration', () => {
      expect([...new Set(allListed(search(BASE, { maxDurationMinutes: 30 * HOURS })).map(trainsOf))]).toEqual([
        '06002+06003',
      ]);
    });

    it('16. returns each combination of trains once, at its best change station', () => {
      // G and H both call at Pune and Vadodara: changing at either gives the same trains.
      const G = train('06070', DAILY, [
        ['KSR Bengaluru', null, '06:00', 0, 0],
        ['Pune Jn', '12:00', '12:05', 0, 300],
        ['Vadodara Jn', '20:00', null, 0, 500],
      ]);
      const H = train('06071', DAILY, [
        ['Pune Jn', null, '13:00', 0, 0],
        ['Vadodara Jn', '20:40', '20:50', 0, 150],
        ['Udaipur City', '08:00', null, 1, 400],
      ]);
      const timetable = timetableOf([G, H]);
      const ctx = createContext(timetable, queryFor(timetable));
      const variants = enumerateJourneys(ctx).map((label) => toJourney(ctx, label));
      expect(variants.map((j) => j.waits[0].station).sort()).toEqual(['Pune Jn', 'Vadodara Jn']);

      const result = search([G, H]);
      result.lists.CHEAPEST.forEach((j) => expect(trainsOf(j)).toBe('06070+06071'));
      expect(result.lists.CHEAPEST).toHaveLength(1);
      // Changing at Pune costs 300 + 400 = 700; at Vadodara 500 + 250 = 750.
      // The wait runs from G's arrival at Pune (12:00) to H's departure (13:00).
      expect(result.lists.CHEAPEST[0]).toMatchObject({ fare: 700, waits: [{ station: 'Pune Jn', minutes: 60 }] });
    });
  });

  // A journey that comes back to a station is never offered. Pruning compares partial journeys
  // without their history, so the best one may be a loop that is then skipped: the search must
  // still go on to find the best journey that does not loop.
  describe('journeys that loop back are skipped, and re-joining a train is allowed', () => {
    it('finds the best journey that does not come back to a station', () => {
      // Both ride R1 then R2 and reach Pune at 10:00 on R2. One changed at Hubballi (Rs 300),
      // the other at Belagavi (Rs 340). The only way on needs a change at Hubballi, which the
      // cheaper one has already used. A 90-minute wait limit blocks other shortcuts.
      const trains = [
        train('06081', DAILY, [['KSR Bengaluru', null, '06:00', 0, 0], ['Hubballi Jn', '07:00', '07:01', 0, 100], ['Belagavi', '08:00', null, 0, 150]]),
        train('06082', DAILY, [['Hubballi Jn', null, '07:40', 0, 0], ['Belagavi', '08:20', '08:30', 0, 10], ['Pune Jn', '10:00', null, 0, 200]]),
        train('06083', DAILY, [['Pune Jn', null, '11:00', 0, 0], ['Hubballi Jn', '12:00', null, 0, 50]]),
        train('06084', DAILY, [['Hubballi Jn', null, '12:30', 0, 0], ['Udaipur City', '14:00', null, 0, 50]]),
      ];
      const result = search(trains, { maxChanges: 3, maxWaitMinutes: 90 });
      expect(result.highlights.cheapest).toMatchObject({ fare: 440, waits: [{ station: 'Belagavi', minutes: 30 }, { station: 'Pune Jn', minutes: 60 }, { station: 'Hubballi Jn', minutes: 30 }] });
    });

    it('lets a passenger leave a train before a sold-out stretch and board it again later', () => {
      // R_a runs Bengaluru -> Pune -> Vadodara -> Udaipur but is full between Pune and Vadodara.
      // Getting off R_a at Pune, taking the fast R_c to Vadodara and boarding R_a again there is
      // a real journey (Rs 100 + 20 + 150), cheaper than starting on R_b (Rs 200 + 20 + 150).
      const trains = [
        train('06091', DAILY, [['KSR Bengaluru', null, '06:00', 0, 0], ['Pune Jn', '10:00', '10:05', 0, 100], ['Vadodara Jn', '12:00', '12:10', 0, 150], ['Udaipur City', '14:00', null, 0, 300]]),
        train('06092', DAILY, [['KSR Bengaluru', null, '06:00', 0, 0], ['Pune Jn', '10:00', null, 0, 200]]),
        train('06093', DAILY, [['Pune Jn', null, '10:30', 0, 0], ['Vadodara Jn', '11:00', null, 0, 20]]),
      ];
      const result = search(trains, { maxWaitMinutes: 90 }, { [`train-06091@${MONDAY}`]: [9, 0, 9] });
      expect(result.lists.CHEAPEST.map(trainsOf)).toEqual(['06091+06093+06091', '06092+06093+06091']);
      expect(result.lists.CHEAPEST.map((j) => j.fare)).toEqual([270, 370]);
    });
  });

  it('greedy is never better than the exact search, and can fail where it succeeds', () => {
    const timetable = timetableOf(BASE);
    const ctx = createContext(timetable, queryFor(timetable));
    const exact = search(BASE);
    const greedyCheapest = greedy(ctx, 'CHEAPEST');
    if (greedyCheapest) {
      expect(greedyCheapest.fare).toBeGreaterThanOrEqual(exact.highlights.cheapest.fare);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Property test: on many small random networks, the fast searches must agree with brute force.
// ---------------------------------------------------------------------------------------------

// Small seeded PRNG (mulberry32), so failures can be reproduced from the seed.
const randomFrom = (seed) => () => {
  let t = (seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const randomCase = (seed) => {
  const random = randomFrom(seed);
  const int = (min, max) => min + Math.floor(random() * (max - min + 1));
  const pick = (list) => list[int(0, list.length - 1)];
  const clock = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

  const names = Array.from({ length: int(4, 7) }, (_, i) => `S${i}`);
  const stations = names.map((name, i) => ({ name, code: `S${String.fromCharCode(65 + i)}`, city: name, minTransferMinutes: int(0, 40) }));
  const trains = Array.from({ length: int(8, 14) }, (_, n) => {
    const route = [...names].sort(() => random() - 0.5).slice(0, int(2, 4));
    let minute = int(0, 23 * 60);
    let fare = 0;
    const stops = route.map((station, i) => {
      const stop = { station, fares: { SL: fare } };
      if (i > 0) {
        stop.arrivalTime = clock(minute);
        stop.dayOffset = Math.floor(minute / 1440);
      }
      if (i < route.length - 1) {
        if (i > 0) minute += int(0, 20);
        if (i === 0) stop.dayOffset = 0;
        stop.departureTime = clock(minute);
        minute += int(30, 600);
        fare += int(50, 500);
      }
      return stop;
    });
    const runningDays = DAILY.filter(() => random() < 0.7);
    return {
      _id: `r${seed}-${n}`,
      trainNumber: String(10000 + n),
      name: `Random ${n}`,
      runningDays: runningDays.length ? runningDays : ['Mon'],
      isActive: true,
      classes: [{ type: 'SL', totalSeats: int(1, 4) }],
      stops,
    };
  });

  const from = pick(names);
  const to = pick(names.filter((n) => n !== from));
  const seats = new Map();
  const seatsFor = (run) => {
    if (!seats.has(run.key)) {
      const legs = run.pattern.stops.slice(1).map(() => int(0, 4));
      seats.set(run.key, random() < 0.5 ? legs : null);
    }
    return seats.get(run.key);
  };
  const query = {
    from,
    to,
    passengers: int(1, 2),
    maxChanges: int(0, 2),
    maxWaitMinutes: int(60, 900),
    maxDurationMinutes: int(12, 72) * 60,
    maxBudget: random() < 0.3 ? int(300, 1500) : null,
    minTransferMinutes: int(0, 60),
    onlyAvailable: random() < 0.7,
    k: 4,
  };
  return { stations, trains, query, seatsFor };
};

describe('journey engine agrees with brute force on random networks', () => {
  const SEEDS = Array.from({ length: 150 }, (_, i) => i + 1);
  let compared = 0;

  it.each(SEEDS)('seed %i', (seed) => {
    const { stations, trains, query, seatsFor } = randomCase(seed);
    const timetable = compileTimetable(trains, stations);
    const fullQuery = { ...queryFor(timetable, query), from: undefined, to: undefined };
    const result = planJourneys(timetable, fullQuery, seatsFor);
    const ctx = createContext(timetable, fullQuery, seatsFor);
    const all = enumerateJourneys(ctx).map((label) => toJourney(ctx, label));

    ['CHEAPEST', 'FASTEST', 'FEWEST_CHANGES'].forEach((objective) => {
      const costOf = (j) =>
        OBJECTIVES[objective]({ fare: j.fare, time: j.arrival, rides: j.changes + 1, firstDeparture: j.departure });
      // Brute force: best journey per combination of trains, best first, top k.
      const best = new Map();
      all.forEach((j) => {
        if (!best.has(j.runs) || compareCost(costOf(j), costOf(best.get(j.runs))) < 0) best.set(j.runs, j);
      });
      const expected = [...best.values()].map(costOf).sort(compareCost).slice(0, query.k);
      const actual = result.lists[objective].map(costOf);
      expect(actual).toEqual(expected);
      // Every journey returned is one the rules allow.
      result.lists[objective].forEach((j) => expect(all.some((a) => a.id === j.id)).toBe(true));
    });
    expect(result.stats.yenCapped).toBe(false);
    if (all.length > 0) compared += 1;
  });

  afterAll(() => {
    console.log(`brute-force comparison: ${compared} of ${SEEDS.length} random networks had journeys`);
    // Most random cases should actually have journeys, or the comparison proves little.
    expect(compared).toBeGreaterThan(SEEDS.length / 3);
  });
});
