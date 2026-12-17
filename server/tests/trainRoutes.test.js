const request = require('supertest');
const app = require('../src/app');
const Train = require('../src/models/Train');
const Booking = require('../src/models/Booking');
const SeatInventory = require('../src/models/SeatInventory');
const {
  stopTimes,
  synthesizeStops,
  validateStops,
  segmentFare,
  segmentMinutes,
  seatsLeft,
  stopIndex,
} = require('../src/utils/trainRoute');
const { migrateRouteStops, pendingRouteMigration } = require('../src/migrations/routeStops');
const {
  adminCookie,
  createUser,
  cookieFor,
  createTestTrain,
  multiStopTrainData,
  createMultiStopTrain,
  bookingData,
  nextRunningDate,
  passengers,
} = require('./helpers');
const { toJourneyDate } = require('../src/utils/dateUtils');

const paths = (res) => res.body.error.details.map((d) => d.path);

describe('route helpers (pure)', () => {
  it('works out stop times across midnight and across days', () => {
    // Arrives 23:50, leaves 00:10: the halt crosses midnight.
    expect(stopTimes({ arrivalTime: '23:50', departureTime: '00:10', dayOffset: 0 })).toEqual({
      arrival: 23 * 60 + 50,
      departure: 24 * 60 + 10,
    });
    expect(stopTimes({ arrivalTime: '06:00', dayOffset: 2 })).toEqual({ arrival: 2 * 1440 + 360, departure: null });
  });

  it('turns a simple train into two stops, arriving next day when the clock time is not later', () => {
    const classes = [{ type: 'SL', fare: 300 }];
    const overnight = synthesizeStops({ source: 'A', destination: 'B', departureTime: '22:00', arrivalTime: '06:00', classes });
    const sameDay = synthesizeStops({ source: 'A', destination: 'B', departureTime: '06:00', arrivalTime: '22:00', classes });

    expect(overnight).toEqual([
      { station: 'A', departureTime: '22:00', dayOffset: 0, fares: { SL: 0 } },
      { station: 'B', arrivalTime: '06:00', dayOffset: 1, fares: { SL: 300 } },
    ]);
    expect(sameDay[1].dayOffset).toBe(0);
    expect(synthesizeStops({ source: 'A', destination: 'B', departureTime: 'bad', arrivalTime: '06:00' })).toBeNull();
  });

  it('accepts a valid multi-stop route', () => {
    expect(validateStops(multiStopTrainData().stops, ['SL', '3A'])).toEqual([]);
  });

  it.each([
    ['a stop reached before the previous one is left', (s) => { s[2].arrivalTime = '23:00'; s[2].dayOffset = 0; }, 'stops.2.arrivalTime'],
    ['a repeated station', (s) => { s[3].station = ' alpha '; }, 'stops.3.station'],
    ['a fare that does not increase', (s) => { s[2].fares.SL = 100; }, 'stops.2.fares.SL'],
    ['a missing class fare', (s) => { delete s[1].fares['3A']; }, 'stops.1.fares.3A'],
    ['a first stop with an arrival time', (s) => { s[0].arrivalTime = '21:00'; }, 'stops.0.arrivalTime'],
    ['a first stop fare above 0', (s) => { s[0].fares.SL = 10; }, 'stops.0.fares.SL'],
    ['a last stop with a departure time', (s) => { s[3].departureTime = '10:00'; }, 'stops.3.departureTime'],
    ['an intermediate stop without a departure', (s) => { delete s[1].departureTime; }, 'stops.1.departureTime'],
  ])('rejects %s', (_, breakIt, path) => {
    const stops = multiStopTrainData().stops.map((stop) => ({ ...stop, fares: { ...stop.fares } }));
    breakIt(stops);
    expect(validateStops(stops, ['SL', '3A']).map((e) => e.path)).toContain(path);
  });

  it('prices, times and counts seats for a part of the route', () => {
    const { stops } = multiStopTrainData();
    expect(segmentFare(stops, '3A', 1, 3)).toBe(700); // 1000 - 300
    expect(segmentMinutes(stops, 1, 3)).toBe(9 * 60 + 20); // 00:10 -> 09:30 next day
    expect(seatsLeft([5, 2, 4], 0, 3)).toBe(2);
    expect(seatsLeft([5, 2, 4], 2, 3)).toBe(4);
    expect(seatsLeft([5, 2, 4], 1, 1)).toBe(0);
    expect(stopIndex(stops, ' charlie')).toBe(2);
  });
});

describe('trains with stops', () => {
  let admin;
  beforeEach(async () => {
    admin = await adminCookie();
  });

  it('gives a train created the simple way its two stops', async () => {
    const train = await createTestTrain({ departureTime: '22:00', arrivalTime: '06:00' });
    expect(train.stops.map((s) => [s.station, s.dayOffset])).toEqual([['Delhi', 0], ['Mumbai', 1]]);
    expect(train.stops[1].fares.toObject()).toEqual({ SL: 300, '3A': 900 });
  });

  it('creates a train from its stops and derives the summary fields and fares', async () => {
    const res = await request(app).post('/api/trains').set('Cookie', admin).send(multiStopTrainData());

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      source: 'Alpha',
      destination: 'Delta',
      departureTime: '22:00',
      arrivalTime: '09:30',
    });
    expect(res.body.data.classes.map((c) => [c.type, c.fare])).toEqual([['SL', 400], ['3A', 1000]]);
    expect(res.body.data.stops).toHaveLength(4);
  });

  it('returns 400 with the failing stop fields', async () => {
    const data = multiStopTrainData();
    data.stops[2].fares.SL = 50; // lower than the stop before
    data.stops[3].station = 'Bravo'; // repeated
    const res = await request(app).post('/api/trains').set('Cookie', admin).send(data);

    expect(res.status).toBe(400);
    expect(paths(res)).toEqual(expect.arrayContaining(['stops.2.fares.SL', 'stops.3.station']));
  });

  it('returns 400 for malformed stops in the request itself', async () => {
    const res = await request(app)
      .post('/api/trains').set('Cookie', admin)
      .send(multiStopTrainData({ stops: [{ station: '', departureTime: '9am', dayOffset: 9 }] }));

    expect(res.status).toBe(400);
    expect(paths(res)).toEqual(
      expect.arrayContaining(['stops', 'stops[0].station', 'stops[0].departureTime', 'stops[0].dayOffset'])
    );
  });

  it('lets the admin form edit a multi-stop train when the route fields are sent unchanged', async () => {
    const train = await createMultiStopTrain();
    // What the admin form sends: every simple field, with the current values.
    const form = {
      name: 'Renamed Express',
      source: 'Alpha',
      destination: 'Delta',
      departureTime: '22:00',
      arrivalTime: '09:30',
      classes: [
        { type: 'SL', totalSeats: 8, fare: 400 },
        { type: '3A', totalSeats: 3, fare: 1000 },
      ],
    };
    const res = await request(app).put(`/api/trains/${train._id}`).set('Cookie', admin).send(form);

    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('Renamed Express');
    expect(res.body.data.stops).toHaveLength(4);
  });

  it('saves a train whose stops are sent back unchanged, with or without class fares', async () => {
    const train = await createMultiStopTrain();
    const { stops } = JSON.parse(JSON.stringify(train));
    for (const classes of [
      [{ type: 'SL', totalSeats: 6 }, { type: '3A', totalSeats: 3 }],
      [{ type: 'SL', totalSeats: 7, fare: 400 }, { type: '3A', totalSeats: 3, fare: 1000 }],
    ]) {
      const res = await request(app).put(`/api/trains/${train._id}`).set('Cookie', admin).send({ stops, classes });
      expect(res.status).toBe(200);
      expect(res.body.data.classes).toEqual([
        { type: 'SL', totalSeats: classes[0].totalSeats, fare: 400 },
        { type: '3A', totalSeats: 3, fare: 1000 },
      ]);
    }
  });

  it('refuses to change the route or fares of a multi-stop train the simple way', async () => {
    const train = await createMultiStopTrain();
    const res = await request(app)
      .put(`/api/trains/${train._id}`).set('Cookie', admin)
      .send({
        destination: 'Echo',
        classes: [
          { type: 'SL', totalSeats: 5, fare: 999 },
          { type: '3A', totalSeats: 3, fare: 1000 },
        ],
      });

    expect(res.status).toBe(400);
    expect(paths(res)).toEqual(expect.arrayContaining(['destination', 'classes.0.fare']));
  });

  it('keeps a simple train\'s two stops in step with its fields', async () => {
    const train = await createTestTrain();
    const res = await request(app)
      .put(`/api/trains/${train._id}`).set('Cookie', admin)
      .send({ destination: 'Pune', arrivalTime: '09:00' });

    expect(res.status).toBe(200);
    const saved = await Train.findById(train._id);
    expect(saved.stops.map((s) => s.station)).toEqual(['Delhi', 'Pune']);
    expect(saved.stops[1].arrivalTime).toBe('09:00');
    expect(saved.stops[1].dayOffset).toBe(1); // 09:00 is before the 10:00 departure
  });

  it('keeps an explicit multi-day arrival of a two-stop train unless its times change', async () => {
    const train = await Train.create(
      multiStopTrainData({
        stops: [
          { station: 'Alpha', departureTime: '10:00', fares: { SL: 0, '3A': 0 } },
          { station: 'Delta', arrivalTime: '08:00', dayOffset: 2, fares: { SL: 500, '3A': 1200 } },
        ],
      })
    );
    await request(app).put(`/api/trains/${train._id}`).set('Cookie', admin).send({ name: 'Long Haul' }).expect(200);
    expect((await Train.findById(train._id)).stops[1].dayOffset).toBe(2);
  });

  describe('changing which stations a train calls at', () => {
    const newRoute = (train) => ({
      stops: [
        ...multiStopTrainData().stops.slice(0, 2),
        { station: 'Delta', arrivalTime: '09:30', dayOffset: 1, fares: { SL: 400, '3A': 1000 } },
      ],
    });

    it('is refused while the train has upcoming confirmed bookings', async () => {
      const train = await createMultiStopTrain();
      const user = await createUser();
      await request(app).post('/api/bookings').set('Cookie', cookieFor(user, 'user')).send(bookingData(train)).expect(201);

      const res = await request(app).put(`/api/trains/${train._id}`).set('Cookie', admin).send(newRoute(train));

      expect(res.status).toBe(409);
      expect((await Train.findById(train._id)).stops).toHaveLength(4); // unchanged
    });

    it('is allowed otherwise, and removes future seat counters laid out for the old route', async () => {
      const train = await createMultiStopTrain();
      const date = toJourneyDate(nextRunningDate(train));
      await SeatInventory.create({ train: train._id, journeyDate: date, classType: 'SL', legs: [5, 5, 5] });

      const res = await request(app).put(`/api/trains/${train._id}`).set('Cookie', admin).send(newRoute(train));

      expect(res.status).toBe(200);
      expect(res.body.data.stops.map((s) => s.station)).toEqual(['Alpha', 'Bravo', 'Delta']);
      expect(await SeatInventory.countDocuments({ train: train._id })).toBe(0);
    });
  });
});

describe('seats per leg', () => {
  let user;
  beforeEach(async () => {
    user = cookieFor(await createUser(), 'user');
  });

  const legsOf = async (train, classType = 'SL') =>
    (await SeatInventory.findOne({ train: train._id, classType })).legs;

  it('books every leg of a multi-stop train, charges the full-route fare, and cancel gives every leg back', async () => {
    const train = await createMultiStopTrain(); // SL: 5 seats, 3 legs, fare 400
    const res = await request(app)
      .post('/api/bookings').set('Cookie', user)
      .send(bookingData(train, { passengers: passengers(2) }));

    expect(res.status).toBe(201);
    expect(res.body.data.totalFare).toBe(800);
    expect(await legsOf(train)).toEqual([3, 3, 3]);

    await request(app).patch(`/api/bookings/pnr/${res.body.data.pnr}/cancel`).set('Cookie', user).expect(200);
    expect(await legsOf(train)).toEqual([5, 5, 5]);
  });

  it('shows the seats free on every leg in search and availability', async () => {
    const train = await createMultiStopTrain();
    const date = nextRunningDate(train);
    // Someone travels only on the middle leg, which has 1 seat left.
    await SeatInventory.create({ train: train._id, journeyDate: toJourneyDate(date), classType: 'SL', legs: [5, 1, 5] });

    const search = await request(app).get(`/api/trains/search?from=alpha&to=delta&date=${date}`);
    const availability = await request(app).get(`/api/trains/${train._id}/availability?date=${date}`);

    expect(search.body.data[0].classes.find((c) => c.type === 'SL').availableSeats).toBe(1);
    expect(availability.body.data.classes.find((c) => c.type === 'SL').availableSeats).toBe(1);

    const full = await request(app)
      .post('/api/bookings').set('Cookie', user)
      .send(bookingData(train, { journeyDate: date, passengers: passengers(2) }));
    expect(full.status).toBe(409);
  });

  it('never books from a counter laid out for a different number of legs', async () => {
    const train = await createMultiStopTrain();
    const date = nextRunningDate(train);
    // A stale counter from a longer route: its first three legs exist, so only the length
    // check stops a booking from silently using it.
    await SeatInventory.create({ train: train._id, journeyDate: toJourneyDate(date), classType: 'SL', legs: [5, 5, 5, 5] });

    const res = await request(app).post('/api/bookings').set('Cookie', user).send(bookingData(train, { journeyDate: date }));

    expect(res.status).toBe(409);
    expect(await legsOf(train)).toEqual([5, 5, 5, 5]);
  });

  describe('reserveSeats / releaseSeats on part of a route', () => {
    const { reserveSeats, releaseSeats } = require('../src/services/seatService');
    let filter;
    beforeEach(async () => {
      const train = await createMultiStopTrain();
      filter = { train: train._id, journeyDate: toJourneyDate(nextRunningDate(train)), classType: 'SL' };
    });
    const reserve = (from, to, seats) => reserveSeats({ filter, legCount: 3, totalSeats: 2, from, to, seats });
    const legs = async () => (await SeatInventory.findOne(filter)).legs;

    it('takes and returns seats only on the legs travelled', async () => {
      expect(await reserve(1, 3, 1)).not.toBeNull();
      expect(await legs()).toEqual([2, 1, 1]);
      await releaseSeats({ filter, from: 1, to: 3, seats: 1 });
      expect(await legs()).toEqual([2, 2, 2]);
    });

    it('never oversells a shared leg under concurrent requests for overlapping trips', async () => {
      // Every request crosses leg 1 (2 seats): whole route A->D, or just B->C.
      const results = await Promise.all([
        ...Array.from({ length: 4 }, () => reserve(0, 3, 1)),
        ...Array.from({ length: 4 }, () => reserve(1, 2, 1)),
      ]);
      const wins = results.map((doc, i) => (doc ? (i < 4 ? 'full' : 'middle') : null)).filter(Boolean);
      const full = wins.filter((w) => w === 'full').length;

      expect(wins).toHaveLength(2);
      expect(await legs()).toEqual([2 - full, 0, 2 - full]);
    });
  });
});

describe('migration of data saved before routes had stops', () => {
  it('adds stops to old trains and splits old seat counters into legs, once', async () => {
    const { insertedId } = await Train.collection.insertOne({
      trainNumber: '99999',
      name: 'Old Express',
      source: 'Delhi',
      destination: 'Jaipur',
      departureTime: '23:00',
      arrivalTime: '05:00',
      runningDays: ['Mon'],
      classes: [{ type: 'SL', totalSeats: 10, fare: 250 }],
      isActive: true,
    });
    await SeatInventory.collection.insertOne({
      train: insertedId,
      journeyDate: toJourneyDate('2030-01-07'),
      classType: 'SL',
      availableSeats: 7,
    });

    expect(await pendingRouteMigration()).toEqual({ trains: 1, counters: 1 });
    expect(await migrateRouteStops()).toEqual({ trains: 1, counters: 1 });
    expect(await migrateRouteStops()).toEqual({ trains: 0, counters: 0 });

    const train = await Train.findById(insertedId);
    expect(train.stops.map((s) => [s.station, s.dayOffset, s.fares.SL])).toEqual([
      ['Delhi', 0, 0],
      ['Jaipur', 1, 250],
    ]);
    const counter = await SeatInventory.collection.findOne({ train: insertedId });
    expect(counter.legs).toEqual([7]);
    expect(counter.availableSeats).toBeUndefined();
    expect(await Booking.countDocuments()).toBe(0);
  });
});
