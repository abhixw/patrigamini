const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const app = require('../src/app');
const Train = require('../src/models/Train');
const Booking = require('../src/models/Booking');
const Journey = require('../src/models/Journey');
const SeatInventory = require('../src/models/SeatInventory');
const { resetTimetable } = require('../src/services/journeyService');
const { today, addDays, formatJourneyDate, toJourneyDate } = require('../src/utils/dateUtils');
const { createUser, cookieFor, adminCookie, passengers } = require('./helpers');

const DAILY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const TOMORROW = formatJourneyDate(addDays(today(), 1));

const train = (trainNumber, seats, stops) =>
  Train.create({
    trainNumber,
    name: `Train ${trainNumber}`,
    runningDays: DAILY,
    classes: [{ type: 'SL', totalSeats: seats }],
    stops: stops.map(([station, arrivalTime, departureTime, dayOffset, SL]) => ({
      station,
      ...(arrivalTime && { arrivalTime }),
      ...(departureTime && { departureTime }),
      dayOffset,
      fares: { SL },
    })),
  });

// Alpha -> Bravo -> Charlie on the first train (5 seats), Charlie -> Delta on the second (3).
let first;
let second;
let owner;
let user;
const setup = async () => {
  resetTimetable();
  first = await train('20001', 5, [['Alpha', null, '06:00', 0, 0], ['Bravo', '08:00', '08:10', 0, 100], ['Charlie', '11:00', null, 0, 200]]);
  second = await train('20002', 3, [['Charlie', null, '12:00', 0, 0], ['Delta', '15:00', null, 0, 250]]);
  owner = await createUser();
  user = cookieFor(owner, 'user');
};

const segments = () => [
  { trainId: first._id.toString(), date: TOMORROW, from: 'Bravo', to: 'Charlie' },
  { trainId: second._id.toString(), date: TOMORROW, from: 'Charlie', to: 'Delta' },
];
const book = (overrides = {}, cookie = user) =>
  request(app)
    .post('/api/journeys/book')
    .set('Cookie', cookie)
    .send({ classType: 'SL', contactPhone: '9876543210', passengers: passengers(1), segments: segments(), ...overrides });
const cancel = (reference, cookie = user) =>
  request(app).patch(`/api/journeys/${reference}/cancel`).set('Cookie', cookie);
const legsOf = async (t) =>
  (await SeatInventory.findOne({ train: t._id, journeyDate: toJourneyDate(TOMORROW), classType: 'SL' }))?.legs;
const nothingBooked = async () => {
  expect(await Booking.countDocuments()).toBe(0);
  expect(await Journey.countDocuments()).toBe(0);
};

describe('on a standalone MongoDB', () => {
  // tests/setup.js connects every file to a standalone in-memory server.
  beforeEach(setup);

  it('refuses with a clear 503 and books nothing', async () => {
    const res = await book();
    expect(res.status).toBe(503);
    expect(res.body.error.message).toMatch(/book each train separately/);
    await nothingBooked();
    expect(await SeatInventory.countDocuments()).toBe(0);
  });
});

describe('on a replica set', () => {
  let replSet;
  beforeAll(async () => {
    await mongoose.disconnect();
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    await mongoose.connect(replSet.getUri());
    await Promise.all(Object.values(mongoose.models).map((model) => model.createIndexes()));
  }, 60000);
  afterAll(async () => {
    await mongoose.disconnect();
    await replSet.stop();
  });
  beforeEach(setup);

  describe('POST /api/journeys/book', () => {
    it('books every train with its own PNR and the server-side fare', async () => {
      const res = await book({ passengers: passengers(2), totalFare: 1, status: 'CANCELLED' });
      expect(res.status).toBe(201);
      const journey = res.body.data;
      expect(journey).toMatchObject({ status: 'CONFIRMED', from: 'Bravo', to: 'Delta', totalFare: 2 * (100 + 250) });
      expect(journey.reference).toMatch(/^J\d{9}$/);
      expect(journey.bookings.map((b) => [b.train.trainNumber, b.fromStation, b.toStation, b.totalFare])).toEqual([
        ['20001', 'Bravo', 'Charlie', 200],
        ['20002', 'Charlie', 'Delta', 500],
      ]);
      expect(new Set(journey.bookings.map((b) => b.pnr)).size).toBe(2);
      expect(await legsOf(first)).toEqual([5, 3]); // only the stretch travelled
      expect(await legsOf(second)).toEqual([1]);

      const read = await request(app).get(`/api/journeys/${journey.reference}`).set('Cookie', user);
      expect(read.status).toBe(200);
      expect(read.body.data.bookings.map((b) => b.pnr)).toEqual(journey.bookings.map((b) => b.pnr));

      const mine = await request(app).get('/api/bookings/mine').set('Cookie', user);
      expect(mine.body.data.map((b) => b.journey.reference)).toEqual([journey.reference, journey.reference]);
      expect(mine.body.data.map((b) => b.train.trainNumber)).toEqual(['20001', '20002']);
    });

    it('books nothing at all when one train is full', async () => {
      const res = await book({ passengers: passengers(4) }); // second train has 3 seats
      expect(res.status).toBe(409);
      expect(res.body.error.message).toMatch(/Nothing was booked/);
      expect(res.body.error.details[0].message).toBe('Train 20002: only 3 seats left in SL');
      await nothingBooked();
    });

    it('gives back the seats already taken when a later step fails', async () => {
      const create = Booking.create.bind(Booking);
      let legsInside;
      jest.spyOn(Booking, 'create').mockImplementation(async (docs, options) => {
        await create([docs[0]], options); // the first booking is written, then the failure
        const counter = await SeatInventory.findOne({ train: first._id }).session(options.session);
        legsInside = counter.legs;
        throw new Error('disk on fire');
      });
      const res = await book();
      expect(res.status).toBe(500);
      expect([...legsInside]).toEqual([5, 4]); // the seats really had been taken in the transaction
      expect(await legsOf(first)).toEqual([5, 5]);
      expect(await legsOf(second)).toEqual([3]);
      await nothingBooked();
    });

    it('tries again with new numbers when a PNR is already taken', async () => {
      const taken = (await book()).body.data.bookings[0].pnr;
      const crypto = require('crypto');
      const realRandom = crypto.randomInt;
      let forced = false;
      jest.spyOn(crypto, 'randomInt').mockImplementation((min, max) => {
        // The first PNR of the next booking repeats the taken one, once.
        if (min === 1 && !forced) return Number(taken[0]);
        if (min === 0 && max === 1e9 && !forced && crypto.randomInt.mock.calls.at(-2)?.[0] === 1) {
          forced = true;
          return Number(taken.slice(1));
        }
        return realRandom(min, max);
      });
      const res = await book();
      expect(forced).toBe(true);
      expect(res.status).toBe(201);
      expect(await legsOf(first)).toEqual([5, 3]); // taken once, not once per attempt
      expect(await Booking.countDocuments()).toBe(4);
    });

    it('never sells a seat twice to journeys and single bookings arriving together', async () => {
      // 3 seats on the second train; 8 journeys and 4 single bookings want one each.
      const single = () =>
        request(app)
          .post('/api/bookings')
          .set('Cookie', user)
          .send({ trainId: second._id.toString(), journeyDate: TOMORROW, classType: 'SL', contactPhone: '9876543210', passengers: passengers(1) });
      const results = await Promise.all([...Array.from({ length: 8 }, () => book()), ...Array.from({ length: 4 }, single)]);
      const statuses = results.map((r) => r.status);
      expect(statuses.filter((s) => s === 201)).toHaveLength(3);
      expect(statuses.filter((s) => s === 409)).toHaveLength(9);

      const journeys = results.slice(0, 8).filter((r) => r.status === 201).length;
      expect(await legsOf(second)).toEqual([0]);
      expect(await legsOf(first)).toEqual([5, 5 - journeys]); // no seat lost by a refused journey
      expect(await Journey.countDocuments()).toBe(journeys);
      expect(await Booking.countDocuments()).toBe(journeys * 2 + (3 - journeys));
    });

    it('refuses trains that do not connect, a single train, and bad input', async () => {
      const [a, b] = segments();
      const apart = await book({ segments: [a, { ...b, date: formatJourneyDate(today()) }] });
      expect(apart.status).toBe(400);
      expect(apart.body.error.message).toBe('These trains do not connect');
      const twice = await book({ segments: [a, a] });
      expect(twice.status).toBe(400);
      expect((await book({ segments: [a] })).status).toBe(400);
      expect((await book({ passengers: [{ name: '', age: 0, gender: 'X' }], contactPhone: '1' })).body.error.details).toHaveLength(4);
      expect((await book({}, '')).status).toBe(401);
      await nothingBooked();
    });
  });

  describe('PATCH /api/journeys/:reference/cancel', () => {
    it('cancels every train and returns exactly the seats held', async () => {
      const { reference } = (await book({ passengers: passengers(2) })).body.data;
      const res = await cancel(reference);
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('CANCELLED');
      expect(res.body.data.bookings.map((b) => b.status)).toEqual(['CANCELLED', 'CANCELLED']);
      expect(await legsOf(first)).toEqual([5, 5]);
      expect(await legsOf(second)).toEqual([3]);
      expect((await cancel(reference)).status).toBe(409);
    });

    it('returns the seats once when two cancellations arrive together', async () => {
      const { reference } = (await book()).body.data;
      const results = await Promise.all([cancel(reference), cancel(reference), cancel(reference)]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);
      expect(await legsOf(first)).toEqual([5, 5]);
      expect(await legsOf(second)).toEqual([3]);
    });

    it('returns the seats once when the journey, one of its PNRs and an admin cancel together', async () => {
      const journey = (await book()).body.data;
      const admin = await adminCookie();
      const onePnr = () =>
        request(app).patch(`/api/bookings/pnr/${journey.bookings[0].pnr}/cancel`).set('Cookie', user);
      const [byPnr, ...whole] = await Promise.all([onePnr(), cancel(journey.reference), cancel(journey.reference, admin)]);
      expect(byPnr.status).toBe(409);
      expect(whole.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await legsOf(first)).toEqual([5, 5]);
      expect(await legsOf(second)).toEqual([3]);
    });

    it('does not let one train be cancelled on its own', async () => {
      const journey = (await book()).body.data;
      const res = await request(app).patch(`/api/bookings/pnr/${journey.bookings[1].pnr}/cancel`).set('Cookie', user);
      expect(res.status).toBe(409);
      expect(res.body.error.message).toBe(`This train is part of journey ${journey.reference}. Cancel the whole journey instead.`);
      expect(await legsOf(second)).toEqual([2]);
    });

    it('hides journeys from other users, but not from an admin', async () => {
      const { reference } = (await book()).body.data;
      const stranger = cookieFor(await createUser(), 'user');
      expect((await request(app).get(`/api/journeys/${reference}`).set('Cookie', stranger)).status).toBe(404);
      expect((await cancel(reference, stranger)).status).toBe(404);
      expect((await cancel('J12')).status).toBe(400);
      expect((await cancel(reference, await adminCookie())).status).toBe(200);
    });

    it('refuses once the journey has started', async () => {
      const { reference } = (await book()).body.data;
      await Journey.updateOne({ reference }, { boardingDate: addDays(today(), -1) });
      const res = await cancel(reference);
      expect(res.status).toBe(400);
      expect(await legsOf(second)).toEqual([2]);
    });
  });

  describe('cached answers', () => {
    const planner = () =>
      request(app).post('/api/journeys/search').send({ from: 'Bravo', to: 'Delta', date: TOMORROW, classType: 'SL' });
    const availability = () => request(app).get(`/api/trains/${second._id}/availability?date=${TOMORROW}`);
    const stats = (admin) => request(app).get('/api/admin/stats').set('Cookie', admin);

    it('are all renewed by a journey booking and by its cancellation', async () => {
      const admin = await adminCookie();
      const read = async () => {
        const all = await Promise.all([planner(), availability(), stats(admin)]);
        return {
          cache: all.map((res) => res.headers['x-cache']),
          planner: all[0].body.data.journeys[0].segments.map((s) => s.seatsLeft),
          availability: all[1].body.data.classes[0].availableSeats,
          bookings: all[2].body.data.totalBookings,
        };
      };
      const ALL = (status) => [status, status, status];
      expect(await read()).toMatchObject({ cache: ALL('MISS'), planner: [5, 3], availability: 3, bookings: 0 });
      expect(await read()).toMatchObject({ cache: ALL('HIT') });

      const { reference } = (await book({ passengers: passengers(2) })).body.data;
      expect(await read()).toMatchObject({ cache: ALL('MISS'), planner: [3, 1], availability: 1, bookings: 2 });
      expect(await read()).toMatchObject({ cache: ALL('HIT') });

      await cancel(reference);
      expect(await read()).toMatchObject({ cache: ALL('MISS'), planner: [5, 3], availability: 3 });
    });

    it('stay valid when a booking is refused, because nothing changed', async () => {
      await planner();
      expect((await book({ passengers: passengers(4) })).status).toBe(409);
      expect((await planner()).headers['x-cache']).toBe('HIT');
    });
  });
});
