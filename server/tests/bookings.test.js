const request = require('supertest');
const app = require('../src/app');
const Booking = require('../src/models/Booking');
const SeatInventory = require('../src/models/SeatInventory');
const {
  createTestTrain,
  bookingData,
  nextNonRunningDate,
  passengers,
  createUser,
  cookieFor,
  adminCookie,
} = require('./helpers');

const seatsLeft = async (train, classType = 'SL') => {
  const inventory = await SeatInventory.findOne({ train: train._id, classType });
  return inventory ? inventory.legs[0] : null; // test trains have one leg
};

// Cookie headers for a signed-in user and admin, fresh for every test.
let user;
let userAccount;
let admin;
beforeEach(async () => {
  userAccount = await createUser();
  user = cookieFor(userAccount, 'user');
  admin = await adminCookie();
});

const book = (data, cookie = user) => request(app).post('/api/bookings').set('Cookie', cookie).send(data);

describe('Booking API', () => {
  describe('POST /api/bookings', () => {
    it('creates a booking with a 10-digit PNR and reduces available seats', async () => {
      const train = await createTestTrain(); // SL has 5 seats
      const res = await book(bookingData(train, { passengers: passengers(2) }));

      expect(res.status).toBe(201);
      expect(res.body.data.pnr).toMatch(/^[1-9]\d{9}$/);
      expect(res.body.data.status).toBe('CONFIRMED');
      expect(await seatsLeft(train)).toBe(3);
    });

    it('ignores totalFare and status sent by the client', async () => {
      const train = await createTestTrain(); // SL fare 300
      const res = await book(
        bookingData(train, { passengers: passengers(2), totalFare: 1, status: 'CANCELLED' })
      );

      expect(res.status).toBe(201);
      expect(res.body.data.totalFare).toBe(600);
      expect(res.body.data.status).toBe('CONFIRMED');
    });

    it('returns 409 when there are not enough seats, and leaves the count unchanged', async () => {
      const train = await createTestTrain(); // 3A has 3 seats
      await book(bookingData(train, { classType: '3A', passengers: passengers(2) }));

      const res = await book(bookingData(train, { classType: '3A', passengers: passengers(2) }));

      expect(res.status).toBe(409);
      expect(await seatsLeft(train, '3A')).toBe(1);
    });

    it('never overbooks when many requests arrive at the same time', async () => {
      const train = await createTestTrain(); // 3A has 3 seats
      const data = bookingData(train, { classType: '3A' });

      const results = await Promise.all(Array.from({ length: 8 }, () => book(data)));
      const statuses = results.map((r) => r.status);

      expect(statuses.filter((s) => s === 201)).toHaveLength(3);
      expect(statuses.filter((s) => s === 409)).toHaveLength(5);
      expect(await seatsLeft(train, '3A')).toBe(0);
      expect(await Booking.countDocuments()).toBe(3);
    });

    it('returns 400 for a past date', async () => {
      const train = await createTestTrain();
      const res = await book(bookingData(train, { journeyDate: '2020-01-01' }));
      expect(res.status).toBe(400);
    });

    it('returns 400 on a day the train does not run', async () => {
      const train = await createTestTrain();
      const res = await book(bookingData(train, { journeyDate: nextNonRunningDate(train) }));

      expect(res.status).toBe(400);
      expect(res.body.error.message).toMatch(/does not run/);
    });

    it('returns 400 for a class the train does not have', async () => {
      const train = await createTestTrain();
      const res = await book(bookingData(train, { classType: '2A' }));
      expect(res.status).toBe(400);
    });

    it('returns 400 for 7 passengers, age 0 or a bad phone', async () => {
      const train = await createTestTrain();

      const tooMany = await book(bookingData(train, { passengers: passengers(7) }));
      const badAge = await book(
        bookingData(train, { passengers: [{ name: 'A', age: 0, gender: 'Male' }] })
      );
      const badPhone = await book(bookingData(train, { contactPhone: '12345' }));

      expect(tooMany.status).toBe(400);
      expect(badAge.status).toBe(400);
      expect(badPhone.status).toBe(400);
    });

    it('returns 404 for an inactive train', async () => {
      const train = await createTestTrain({ isActive: false });
      const res = await book(bookingData(train));
      expect(res.status).toBe(404);
    });

    it('gives the seats back if saving the booking fails', async () => {
      const train = await createTestTrain();
      jest.spyOn(Booking, 'create').mockRejectedValueOnce(new Error('Simulated database failure'));

      const res = await book(bookingData(train, { passengers: passengers(2) }));

      expect(res.status).toBe(500);
      expect(res.body.error.message).toBe('Internal Server Error'); // no internal details leaked
      expect(await seatsLeft(train)).toBe(5);
    });
  });

  describe('GET /api/bookings/pnr/:pnr', () => {
    it('returns the booking with train details', async () => {
      const train = await createTestTrain();
      const { body } = await book(bookingData(train));

      const res = await request(app).get(`/api/bookings/pnr/${body.data.pnr}`).set('Cookie', user);

      expect(res.status).toBe(200);
      expect(res.body.data.train.name).toBe('Test Express');
    });

    it('returns 400 for a malformed PNR and 404 for an unknown one', async () => {
      const bad = await request(app).get('/api/bookings/pnr/abc').set('Cookie', user);
      const unknown = await request(app).get('/api/bookings/pnr/1234567890').set('Cookie', user);

      expect(bad.status).toBe(400);
      expect(unknown.status).toBe(404);
    });
  });

  describe('PATCH /api/bookings/pnr/:pnr/cancel', () => {
    it('cancels the booking and restores the seats', async () => {
      const train = await createTestTrain();
      const { body } = await book(bookingData(train, { passengers: passengers(2) }));
      expect(await seatsLeft(train)).toBe(3);

      const res = await request(app)
        .patch(`/api/bookings/pnr/${body.data.pnr}/cancel`)
        .set('Cookie', user);

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('CANCELLED');
      expect(res.body.data.cancelledAt).toBeTruthy();
      expect(await seatsLeft(train)).toBe(5);
    });

    it('returns 409 when cancelling twice and does not restore seats twice', async () => {
      const train = await createTestTrain();
      const { body } = await book(bookingData(train, { passengers: passengers(2) }));
      const url = `/api/bookings/pnr/${body.data.pnr}/cancel`;

      // Both requests at the same time: exactly one may succeed.
      const [a, b] = await Promise.all([
        request(app).patch(url).set('Cookie', user),
        request(app).patch(url).set('Cookie', user),
      ]);

      expect([a.status, b.status].sort()).toEqual([200, 409]);
      expect(await seatsLeft(train)).toBe(5);
    });

    it('returns 400 when the journey date has passed', async () => {
      const train = await createTestTrain();
      await Booking.create({
        pnr: '1234567890',
        user: userAccount._id,
        train: train._id,
        journeyDate: new Date('2020-01-06T00:00:00Z'),
        classType: 'SL',
        passengers: [{ name: 'A', age: 30, gender: 'Male' }],
        totalFare: 300,
        contactPhone: '9876543210',
      });

      const res = await request(app).patch('/api/bookings/pnr/1234567890/cancel').set('Cookie', user);

      expect(res.status).toBe(400);
    });
  });

  describe('GET /api/bookings (passenger chart)', () => {
    it('lists bookings for a train and date in booking order', async () => {
      const train = await createTestTrain();
      const data = bookingData(train);
      const first = await book(data);
      const second = await book(data);

      const res = await request(app)
        .get(`/api/bookings?trainId=${train._id}&date=${data.journeyDate}`)
        .set('Cookie', admin);

      expect(res.status).toBe(200);
      expect(res.body.data.map((b) => b.pnr)).toEqual([first.body.data.pnr, second.body.data.pnr]);
    });
  });

  describe('GET /api/admin/stats', () => {
    it('counts bookings and sums revenue from confirmed bookings only', async () => {
      const train = await createTestTrain();
      await book(bookingData(train, { passengers: passengers(2) })); // 600
      const { body } = await book(bookingData(train)); // 300, then cancelled
      await request(app).patch(`/api/bookings/pnr/${body.data.pnr}/cancel`).set('Cookie', user);

      const res = await request(app).get('/api/admin/stats').set('Cookie', admin);

      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        totalTrains: 1,
        totalBookings: 2,
        confirmedBookings: 1,
        cancelledBookings: 1,
        totalRevenue: 600,
      });
      expect(res.body.data.topTrains[0].trainNumber).toBe('12345');
    });
  });
});
