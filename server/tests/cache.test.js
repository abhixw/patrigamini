const request = require('supertest');
const app = require('../src/app');
const { setRedisClient } = require('../src/config/redis');
const {
  createTestTrain,
  nextRunningDate,
  bookingData,
  passengers,
  userCookie,
  adminCookie,
} = require('./helpers');

const search = (date) => request(app).get(`/api/trains/search?from=Delhi&to=Mumbai&date=${date}`);
const slSeats = (res) => res.body.data[0].classes.find((c) => c.type === 'SL').availableSeats;

describe('Redis caching', () => {
  let user;
  let admin;
  beforeEach(async () => {
    user = await userCookie();
    admin = await adminCookie();
  });

  it('serves the second identical search from the cache', async () => {
    const train = await createTestTrain();
    const date = nextRunningDate(train);

    const first = await search(date);
    const second = await search(date);

    expect(first.headers['x-cache']).toBe('MISS');
    expect(second.headers['x-cache']).toBe('HIT');
    expect(second.body).toEqual(first.body);
  });

  it('treats different capitalisation as the same cached search', async () => {
    const train = await createTestTrain();
    const date = nextRunningDate(train);

    await search(date);
    const res = await request(app).get(`/api/trains/search?from=DELHI&to=mumbai&date=${date}`);

    expect(res.headers['x-cache']).toBe('HIT');
  });

  it('never serves stale seat counts after a booking or cancellation', async () => {
    const train = await createTestTrain(); // SL has 5 seats
    const date = nextRunningDate(train);
    await search(date);
    expect(slSeats(await search(date))).toBe(5); // cached

    const booked = await request(app)
      .post('/api/bookings').set('Cookie', user)
      .send(bookingData(train, { journeyDate: date, passengers: passengers(2) }));

    const afterBooking = await search(date);
    expect(afterBooking.headers['x-cache']).toBe('MISS');
    expect(slSeats(afterBooking)).toBe(3);

    await request(app).patch(`/api/bookings/pnr/${booked.body.data.pnr}/cancel`).set('Cookie', user);
    expect(slSeats(await search(date))).toBe(5);
  });

  it('never serves stale booking-page availability after a booking', async () => {
    const train = await createTestTrain(); // SL has 5 seats
    const date = nextRunningDate(train);
    const url = `/api/trains/${train._id}/availability?date=${date}`;
    const sl = (res) => res.body.data.classes.find((c) => c.type === 'SL').availableSeats;

    await request(app).get(url);
    const cached = await request(app).get(url);
    expect(cached.headers['x-cache']).toBe('HIT');

    await request(app)
      .post('/api/bookings')
      .set('Cookie', user)
      .send(bookingData(train, { journeyDate: date, passengers: passengers(2) }));
    const after = await request(app).get(url);

    expect(after.headers['x-cache']).toBe('MISS');
    expect(sl(after)).toBe(3);
  });

  it('invalidates cached searches when a train is edited', async () => {
    const train = await createTestTrain();
    const date = nextRunningDate(train);
    await search(date);

    await request(app).put(`/api/trains/${train._id}`).set('Cookie', admin).send({ name: 'Renamed Express' });
    const res = await search(date);

    expect(res.headers['x-cache']).toBe('MISS');
    expect(res.body.data[0].name).toBe('Renamed Express');
  });

  it('caches admin stats and refreshes them after a booking', async () => {
    const train = await createTestTrain();
    const first = await request(app).get('/api/admin/stats').set('Cookie', admin);
    const cached = await request(app).get('/api/admin/stats').set('Cookie', admin);
    expect(cached.headers['x-cache']).toBe('HIT');
    expect(first.body.data.totalBookings).toBe(0);

    await request(app).post('/api/bookings').set('Cookie', user).send(bookingData(train));
    const after = await request(app).get('/api/admin/stats').set('Cookie', admin);

    expect(after.headers['x-cache']).toBe('MISS');
    expect(after.body.data.totalBookings).toBe(1);
  });

  it('keeps working without Redis', async () => {
    setRedisClient(null);
    const train = await createTestTrain();

    const res = await search(nextRunningDate(train));

    expect(res.status).toBe(200);
    expect(res.headers['x-cache']).toBe('OFF');
    expect(res.body.data).toHaveLength(1);
  });

  it('keeps working when Redis commands fail', async () => {
    const broken = {
      get: () => Promise.reject(new Error('Redis down')),
      set: () => Promise.reject(new Error('Redis down')),
      incr: () => Promise.reject(new Error('Redis down')),
    };
    setRedisClient(broken);
    const train = await createTestTrain();

    const res = await search(nextRunningDate(train));
    const booking = await request(app).post('/api/bookings').set('Cookie', user).send(bookingData(train));

    expect(res.status).toBe(200);
    expect(booking.status).toBe(201);
  });
});
