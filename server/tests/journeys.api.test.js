const request = require('supertest');
const app = require('../src/app');
const Train = require('../src/models/Train');
const Station = require('../src/models/Station');
const SeatInventory = require('../src/models/SeatInventory');
const Booking = require('../src/models/Booking');
const { resetTimetable } = require('../src/services/journeyService');
const { today, addDays, formatJourneyDate } = require('../src/utils/dateUtils');
const { createUser, cookieFor, adminCookie, passengers, createMultiStopTrain, nextRunningDate } = require('./helpers');

const DAILY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const TOMORROW = formatJourneyDate(addDays(today(), 1));

// [station, arrival, departure, dayOffset, SL fare]; 3A costs three times SL.
const dailyTrain = (trainNumber, name, stops) =>
  Train.create({
    trainNumber,
    name,
    runningDays: DAILY,
    classes: [
      { type: 'SL', totalSeats: 5 },
      { type: '3A', totalSeats: 3 },
    ],
    stops: stops.map(([station, arrivalTime, departureTime, dayOffset, sl]) => ({
      station,
      ...(arrivalTime && { arrivalTime }),
      ...(departureTime && { departureTime }),
      dayOffset,
      fares: { SL: sl, '3A': sl * 3 },
    })),
  });

// Alpha -> Delta: the slow direct train (Rs 900, 14 h), or two fast trains changing at
// Charlie (Rs 200 + 250 = 450, 8 h, a 60-minute change; Charlie asks for 30).
let slow;
let toCharlie;
let toDelta;
beforeEach(async () => {
  resetTimetable(); // the compiled timetable lives in memory; every test has a new database
  await Station.create([
    { name: 'Alpha', code: 'ALP', city: 'Metro', minTransferMinutes: 20 },
    { name: 'Alpha East', code: 'ALE', city: 'Metro', minTransferMinutes: 20 },
    { name: 'Charlie', code: 'CHA', city: 'Charlie', minTransferMinutes: 30 },
  ]);
  slow = await dailyTrain('10001', 'Direct Slow', [
    ['Alpha', null, '06:00', 0, 0],
    ['Bravo', '09:00', '09:10', 0, 150],
    ['Charlie', '14:00', '14:10', 0, 400],
    ['Delta', '20:00', null, 0, 900],
  ]);
  toCharlie = await dailyTrain('10002', 'Alpha Charlie Fast', [
    ['Alpha', null, '07:00', 0, 0],
    ['Charlie', '11:00', null, 0, 200],
  ]);
  toDelta = await dailyTrain('10003', 'Charlie Delta Fast', [
    ['Charlie', null, '12:00', 0, 0],
    ['Delta', '15:00', null, 0, 250],
  ]);
});

const search = (body) => request(app).post('/api/journeys/search').send({ from: 'Alpha', to: 'Delta', date: TOMORROW, ...body });
const trainsOf = (journey) => journey.segments.map((s) => s.trainNumber).join('+');

let user;
beforeEach(async () => {
  user = cookieFor(await createUser(), 'user');
});
const book = (data) =>
  request(app)
    .post('/api/bookings')
    .set('Cookie', user)
    .send({ classType: 'SL', passengers: passengers(1), contactPhone: '9876543210', ...data });

describe('POST /api/journeys/search', () => {
  it('finds the direct train and the faster, cheaper connection, with each objective', async () => {
    const res = await search({});
    expect(res.status).toBe(200);
    const { data } = res.body;

    expect(data.direct.map(trainsOf)).toEqual(['10001']);
    expect(data.direct[0]).toMatchObject({ fare: 900, changes: 0, durationMinutes: 14 * 60 });

    expect(trainsOf(data.highlights.cheapest)).toBe('10002+10003');
    expect(data.highlights.cheapest).toMatchObject({
      fare: 450,
      totalFare: 450,
      changes: 1,
      durationMinutes: 8 * 60,
      waits: [{ station: 'Charlie', minutes: 60 }],
      available: true,
    });
    expect(data.highlights.cheapest.departureAt).toEqual({ date: TOMORROW, time: '07:00', dayOffset: 0 });
    expect(trainsOf(data.highlights.fastest)).toBe('10002+10003');
    expect(trainsOf(data.highlights.fewestChanges)).toBe('10001');
    expect(data.lists.CHEAPEST.map(trainsOf)).toEqual(['10002+10003', '10002+10001', '10001']);
    expect(data.lists.CHEAPEST.map((j) => j.fare)).toEqual([450, 700, 900]);
    expect(data.query).toMatchObject({ classType: 'SL', passengers: 1, objective: 'BALANCED', maxChanges: 2 });
    expect(data.stats.searchCapped).toBe(false);
  });

  it('caches the answer and reports where the time went', async () => {
    const first = await search({});
    expect(first.headers['x-cache']).toBe('MISS');
    expect(first.headers['server-timing']).toMatch(/app;desc="Patrigamini API";dur=[\d.]+, timetable;dur=[\d.]+, seats;dur=[\d.]+, route;dur=[\d.]+/);

    const second = await search({ from: '  alpha ', objective: 'BALANCED' }); // same search, written differently
    expect(second.headers['x-cache']).toBe('HIT');
    expect(second.body.data).toEqual(first.body.data);
  });

  it('prices the class and the number of passengers asked for', async () => {
    const res = await search({ classType: '3A', passengers: 2 });
    expect(res.body.data.highlights.cheapest).toMatchObject({ fare: 1350, totalFare: 2700 });
  });

  it('searches every station of a city', async () => {
    await dailyTrain('10004', 'East Delta', [
      ['Alpha East', null, '05:00', 0, 0],
      ['Delta', '10:00', null, 0, 300],
    ]);
    resetTimetable(); // created directly in the database, not through the API
    const res = await search({ from: 'metro' });
    expect(res.status).toBe(200);
    expect(res.body.data.query.from).toEqual({ kind: 'city', name: 'Metro', stations: ['Alpha', 'Alpha East'] });
    expect(trainsOf(res.body.data.highlights.cheapest)).toBe('10004');
    expect(res.body.data.direct.map(trainsOf)).toEqual(['10004', '10001']);
  });

  it('respects the maximum number of changes', async () => {
    const res = await search({ maxChanges: 0 });
    expect(res.body.data.lists.CHEAPEST.map(trainsOf)).toEqual(['10001']);
  });

  it('respects the budget per passenger', async () => {
    const res = await search({ maxBudget: 500 });
    expect(res.body.data.lists.CHEAPEST.map(trainsOf)).toEqual(['10002+10003']);
  });

  it('respects the transfer time the passenger asks for', async () => {
    const res = await search({ minTransferMinutes: 90 });
    expect(res.body.data.highlights.cheapest.fare).toBe(700); // the 60-minute change is too short
  });

  it('stops offering a connection once a leg sells out, and the cached answer is not reused', async () => {
    expect((await search({})).headers['x-cache']).toBe('MISS');
    const sold = await book({ trainId: toDelta._id.toString(), journeyDate: TOMORROW, passengers: passengers(5) });
    expect(sold.status).toBe(201);

    const res = await search({});
    expect(res.headers['x-cache']).toBe('MISS');
    expect(res.body.data.highlights.cheapest).toMatchObject({ fare: 700 });
    expect(trainsOf(res.body.data.highlights.cheapest)).toBe('10002+10001');

    // Sold-out journeys can still be listed on request, marked unavailable.
    const all = await search({ onlyAvailable: false });
    const sellOut = all.body.data.lists.CHEAPEST[0];
    expect(trainsOf(sellOut)).toBe('10002+10003');
    expect(sellOut.available).toBe(false);
    expect(sellOut.segments[1]).toMatchObject({ seatsLeft: 0, available: false });
  });

  it('sees a train an admin adds at once', async () => {
    await search({});
    const created = await request(app)
      .post('/api/trains')
      .set('Cookie', await adminCookie())
      .send({
        trainNumber: '10005',
        name: 'New Delta Link',
        source: 'Alpha',
        destination: 'Delta',
        departureTime: '08:00',
        arrivalTime: '12:00',
        runningDays: DAILY,
        classes: [{ type: 'SL', totalSeats: 10, fare: 300 }],
      });
    expect(created.status).toBe(201);
    const res = await search({});
    expect(res.headers['x-cache']).toBe('MISS');
    expect(trainsOf(res.body.data.highlights.cheapest)).toBe('10005');
  });

  it('rejects places it does not know, and the same place twice', async () => {
    const unknown = await search({ to: 'Zulu' });
    expect(unknown.status).toBe(400);
    expect(unknown.body.error.message).toBe('To: no station or city called "Zulu"');

    const same = await search({ from: 'Alpha', to: 'metro' }); // Alpha is one of Metro's stations
    expect(same.status).toBe(400);
    expect(same.body.error.message).toBe('From and to are the same place');
  });

  it('validates the search settings', async () => {
    const res = await search({ objective: 'BEST', maxChanges: 7, maxWaitMinutes: 5, onlyAvailable: 'yes', classType: '1A', date: '2020-01-01' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.path).sort()).toEqual(
      ['classType', 'date', 'maxChanges', 'maxWaitMinutes', 'objective', 'onlyAvailable'].sort()
    );
    const missing = await request(app).post('/api/journeys/search').send({});
    expect(missing.body.error.details.map((d) => d.path)).toEqual(expect.arrayContaining(['from', 'to', 'date']));
  });
});

describe('Partial-route bookings (one train, between two of its stops)', () => {
  const legsOf = async (train, journeyDate) =>
    (await SeatInventory.findOne({ train: train._id, journeyDate, classType: 'SL' })).legs;

  it('charges the stretch travelled and holds seats only on its legs', async () => {
    const res = await book({ trainId: slow._id.toString(), journeyDate: TOMORROW, from: 'bravo', to: 'Charlie', passengers: passengers(2) });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      fromStation: 'Bravo',
      toStation: 'Charlie',
      fromStop: 1,
      toStop: 2,
      totalFare: 2 * (400 - 150),
      departureTime: '09:10',
      arrivalTime: '14:00',
    });
    expect(formatJourneyDate(res.body.data.boardingDate)).toBe(TOMORROW);
    expect(await legsOf(slow, new Date(TOMORROW))).toEqual([5, 3, 5]);

    // The other legs are still on sale: all 5 seats from Alpha to Bravo and Charlie to Delta.
    const before = await book({ trainId: slow._id.toString(), journeyDate: TOMORROW, to: 'Bravo', passengers: passengers(5) });
    expect(before.status).toBe(201);
    const across = await book({ trainId: slow._id.toString(), journeyDate: TOMORROW, from: 'Bravo', to: 'Delta', passengers: passengers(4) });
    expect(across.status).toBe(409);

    const cancelled = await request(app).patch(`/api/bookings/pnr/${res.body.data.pnr}/cancel`).set('Cookie', user);
    expect(cancelled.status).toBe(200);
    expect(await legsOf(slow, new Date(TOMORROW))).toEqual([0, 5, 5]);
  });

  it('still books the whole route when no stations are given', async () => {
    const res = await book({ trainId: slow._id.toString(), journeyDate: TOMORROW });
    expect(res.body.data).toMatchObject({ fromStation: 'Alpha', toStation: 'Delta', fromStop: 0, toStop: 3, totalFare: 900 });
    expect(await legsOf(slow, new Date(TOMORROW))).toEqual([4, 4, 4]);
  });

  it('rejects stations off the route, in the wrong order or the same', async () => {
    const off = await book({ trainId: slow._id.toString(), journeyDate: TOMORROW, from: 'Zulu' });
    expect(off.status).toBe(400);
    expect(off.body.error.message).toBe('Train 10001 does not stop at Zulu');

    const backwards = await book({ trainId: slow._id.toString(), journeyDate: TOMORROW, from: 'Charlie', to: 'Bravo' });
    expect(backwards.status).toBe(400);
    expect(backwards.body.error.message).toBe('On train 10001, Charlie must come before Bravo');

    const same = await book({ trainId: slow._id.toString(), journeyDate: TOMORROW, from: 'Bravo', to: 'bravo' });
    expect(same.status).toBe(400);
    expect(same.body.error.details[0].message).toBe('Boarding and destination stations must be different');
    expect(await Booking.countDocuments()).toBe(0);
  });

  it('boards a train that left its first stop the day before', async () => {
    // Multi Stop Express leaves Alpha at 22:00 (Mon/Wed/Fri) and leaves Bravo at 00:10 the
    // next day. Boarding at Bravo on a Tuesday is the Monday run.
    await Train.deleteMany({});
    const overnight = await createMultiStopTrain();
    const runDate = nextRunningDate(overnight);
    const boardingDate = formatJourneyDate(addDays(new Date(runDate), 1));

    const res = await book({ trainId: overnight._id.toString(), journeyDate: boardingDate, from: 'Bravo', to: 'Delta' });
    expect(res.status).toBe(201);
    expect(formatJourneyDate(res.body.data.journeyDate)).toBe(runDate);
    expect(formatJourneyDate(res.body.data.boardingDate)).toBe(boardingDate);
    expect(res.body.data).toMatchObject({ totalFare: 400 - 100, departureTime: '00:10', arrivalTime: '09:30' });
    expect(formatJourneyDate(res.body.data.arrivalDate)).toBe(boardingDate);
    expect(await legsOf(overnight, new Date(runDate))).toEqual([5, 4, 4]);

    // On the run date itself there is no train at Bravo (the day before is not a running day).
    const wrongDay = await book({ trainId: overnight._id.toString(), journeyDate: runDate, from: 'Bravo', to: 'Delta' });
    expect(wrongDay.status).toBe(400);
    expect(wrongDay.body.error.message).toMatch(/^Train 23456 does not call at Bravo on /);
  });
});

describe('POST /api/journeys/quote', () => {
  const quote = (segments, body = {}) =>
    request(app).post('/api/journeys/quote').send({ classType: 'SL', passengers: 2, segments, ...body });
  const leg = (train, from, to, date = TOMORROW) => ({ trainId: train._id.toString(), date, from, to });

  it('re-checks a connecting journey against live data', async () => {
    const res = await quote([leg(toCharlie, 'Alpha', 'Charlie'), leg(toDelta, 'Charlie', 'Delta')]);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.data).toMatchObject({
      bookable: true,
      problems: [],
      fare: 450,
      totalFare: 900,
      durationMinutes: 8 * 60,
      connections: [{ station: 'Charlie', waitMinutes: 60, minTransferMinutes: 30, ok: true }],
    });
    expect(res.body.data.segments.map((s) => [s.fare, s.seatsLeft])).toEqual([[200, 5], [250, 5]]);
  });

  it('flags a change that is too short, at a different station, or without seats', async () => {
    await Station.updateOne({ name: 'Charlie' }, { minTransferMinutes: 90 });
    const tight = await quote([leg(toCharlie, 'Alpha', 'Charlie'), leg(toDelta, 'Charlie', 'Delta')]);
    expect(tight.body.data.bookable).toBe(false);
    expect(tight.body.data.problems).toEqual(['Change 1 at Charlie: 60 min, but at least 90 min are needed']);

    const elsewhere = await quote([leg(toCharlie, 'Alpha', 'Charlie'), leg(slow, 'Bravo', 'Delta')]);
    expect(elsewhere.body.data.problems).toContain('Change 1: train 10002 ends at Charlie but train 10001 starts at Bravo');

    await book({ trainId: toDelta._id.toString(), journeyDate: TOMORROW, passengers: passengers(4) });
    const full = await quote([leg(toDelta, 'Charlie', 'Delta')]);
    expect(full.body.data.problems).toEqual(['Train 10003: only 1 seat left in SL']);
    expect(full.body.data.segments[0]).toMatchObject({ seatsLeft: 1, available: false });
  });

  it('rejects segments that do not exist', async () => {
    const off = await quote([leg(toCharlie, 'Alpha', 'Delta')]);
    expect(off.status).toBe(400);
    expect(off.body.error.message).toBe('Segment 1: Train 10002 does not stop at Delta');

    const missing = await quote([{ ...leg(toCharlie, 'Alpha', 'Charlie'), trainId: '64b000000000000000000000' }]);
    expect(missing.status).toBe(404);

    const tooMany = await quote(Array(5).fill(leg(toCharlie, 'Alpha', 'Charlie')));
    expect(tooMany.status).toBe(400);
    const none = await quote([]);
    expect(none.status).toBe(400);
  });
});

describe('GET /api/stations', () => {
  it('lists the stations trains call at, with their city', async () => {
    const res = await request(app).get('/api/stations');
    expect(res.status).toBe(200);
    // Alpha East has a Station record but no train, so it is not offered.
    expect(res.body.data).toEqual([
      { name: 'Bravo', code: null, city: 'Bravo' },
      { name: 'Charlie', code: 'CHA', city: 'Charlie' },
      { name: 'Delta', code: null, city: 'Delta' },
      { name: 'Alpha', code: 'ALP', city: 'Metro' },
    ]);
  });

  it('includes intermediate stops and cities in the place names used by search and AI', async () => {
    const res = await request(app).get('/api/trains/stations');
    // Alpha is in the city of Metro; Charlie's city has the same name as the station.
    expect(res.body.data).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta', 'Metro']);
  });
});
