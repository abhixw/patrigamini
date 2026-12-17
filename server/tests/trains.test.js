const request = require('supertest');
const app = require('../src/app');
const Booking = require('../src/models/Booking');
const SeatInventory = require('../src/models/SeatInventory');
const {
  trainData,
  createTestTrain,
  nextRunningDate,
  nextNonRunningDate,
  adminCookie,
  createUser,
} = require('./helpers');
const { toJourneyDate } = require('../src/utils/dateUtils');

describe('Train API', () => {
  let admin; // Cookie header for a signed-in admin (train writes are admin-only)
  beforeEach(async () => {
    admin = await adminCookie();
  });

  describe('POST /api/trains', () => {
    it('creates a train and returns 201', async () => {
      const res = await request(app).post('/api/trains').set('Cookie', admin).send(trainData());

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.trainNumber).toBe('12345');
      expect(res.body.data.isActive).toBe(true);
    });

    it('returns 409 for a duplicate trainNumber', async () => {
      await createTestTrain();
      const res = await request(app).post('/api/trains').set('Cookie', admin).send(trainData());

      expect(res.status).toBe(409);
      expect(res.body.error.details[0].path).toBe('trainNumber');
    });

    it('returns 400 with field details when required fields are missing', async () => {
      const res = await request(app).post('/api/trains').set('Cookie', admin).send({ trainNumber: '12345' });

      expect(res.status).toBe(400);
      const fields = res.body.error.details.map((d) => d.path);
      expect(fields).toEqual(expect.arrayContaining(['name', 'source', 'destination', 'classes']));
    });

    it('returns 400 when source and destination are the same (case-insensitive)', async () => {
      const res = await request(app)
        .post('/api/trains').set('Cookie', admin)
        .send(trainData({ source: 'Delhi', destination: ' delhi' }));

      expect(res.status).toBe(400);
    });

    it('returns 400 for an invalid trainNumber, time or repeated class', async () => {
      const res = await request(app)
        .post('/api/trains').set('Cookie', admin)
        .send(
          trainData({
            trainNumber: '123',
            departureTime: '25:00',
            classes: [
              { type: 'SL', totalSeats: 5, fare: 300 },
              { type: 'SL', totalSeats: 5, fare: 300 },
            ],
          })
        );

      expect(res.status).toBe(400);
      const fields = res.body.error.details.map((d) => d.path);
      expect(fields).toEqual(expect.arrayContaining(['trainNumber', 'departureTime', 'classes']));
    });
  });

  describe('GET /api/trains/:id', () => {
    it('returns 400 for an invalid id', async () => {
      const res = await request(app).get('/api/trains/abc');
      expect(res.status).toBe(400);
    });

    it('returns 404 for a valid id that does not exist', async () => {
      const res = await request(app).get('/api/trains/64b7f0c2a1b2c3d4e5f60718');
      expect(res.status).toBe(404);
    });
  });

  describe('PUT /api/trains/:id', () => {
    it('updates a train', async () => {
      const train = await createTestTrain();
      const res = await request(app).put(`/api/trains/${train._id}`).set('Cookie', admin).send({ name: 'Renamed' });

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe('Renamed');
    });

    it('runs model validators on update (destination equal to existing source)', async () => {
      const train = await createTestTrain({ source: 'Delhi', destination: 'Mumbai' });
      // Only destination is sent, so only the model's pre-validate hook can catch this.
      const res = await request(app).put(`/api/trains/${train._id}`).set('Cookie', admin).send({ destination: 'DELHI' });

      expect(res.status).toBe(400);
    });
  });

  describe('GET /api/trains/search', () => {
    it('returns only trains that run on that weekday, matching case-insensitively', async () => {
      const runsMwf = await createTestTrain({ trainNumber: '11111', runningDays: ['Mon', 'Wed', 'Fri'] });
      await createTestTrain({ trainNumber: '22222', runningDays: ['Tue', 'Thu', 'Sat', 'Sun'] });

      const date = nextRunningDate(runsMwf);
      const res = await request(app).get(`/api/trains/search?from=DELHI&to=mumbai&date=${date}`);

      expect(res.status).toBe(200);
      expect(res.body.data.map((t) => t.trainNumber)).toEqual(['11111']);
      expect(res.body.data[0].classes[0].availableSeats).toBe(5);
    });

    it('returns an empty list on a day the train does not run', async () => {
      const train = await createTestTrain();
      const date = nextNonRunningDate(train);
      const res = await request(app).get(`/api/trains/search?from=Delhi&to=Mumbai&date=${date}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
    });

    it('returns 400 for a past date or missing params', async () => {
      const past = await request(app).get('/api/trains/search?from=Delhi&to=Mumbai&date=2020-01-01');
      const missing = await request(app).get('/api/trains/search?from=Delhi');

      expect(past.status).toBe(400);
      expect(missing.status).toBe(400);
    });
  });

  describe('DELETE /api/trains/:id', () => {
    it('deletes a train, then returns 404 for the same id', async () => {
      const train = await createTestTrain();

      const first = await request(app).delete(`/api/trains/${train._id}`).set('Cookie', admin);
      const second = await request(app).delete(`/api/trains/${train._id}`).set('Cookie', admin);

      expect(first.status).toBe(200);
      expect(second.status).toBe(404);
    });

    it('returns 409 when the train has upcoming confirmed bookings', async () => {
      const train = await createTestTrain();
      await Booking.create({
        pnr: '1234567890',
        user: (await createUser())._id,
        train: train._id,
        journeyDate: toJourneyDate(nextRunningDate(train)),
        classType: 'SL',
        passengers: [{ name: 'A', age: 30, gender: 'Male' }],
        totalFare: 300,
        contactPhone: '9876543210',
      });

      const res = await request(app).delete(`/api/trains/${train._id}`).set('Cookie', admin);

      expect(res.status).toBe(409);
    });
  });

  describe('GET /api/trains/:id/availability', () => {
    it('returns the train with seats left on that date, in one call', async () => {
      const train = await createTestTrain(); // SL has 5 seats
      const date = nextRunningDate(train);
      await Booking.create({
        pnr: '1234567890',
        user: (await createUser())._id,
        train: train._id,
        journeyDate: toJourneyDate(date),
        classType: 'SL',
        passengers: [{ name: 'A', age: 30, gender: 'Male' }],
        totalFare: 300,
        contactPhone: '9876543210',
      });
      await SeatInventory.create({ train: train._id, journeyDate: toJourneyDate(date), classType: 'SL', availableSeats: 4 });

      const res = await request(app).get(`/api/trains/${train._id}/availability?date=${date}`);

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe('Test Express');
      const seats = Object.fromEntries(res.body.data.classes.map((c) => [c.type, c.availableSeats]));
      expect(seats).toEqual({ SL: 4, '3A': 3 }); // 3A has no counter yet: all seats free
    });

    it('returns 400 on a day the train does not run, 404 for an inactive train', async () => {
      const train = await createTestTrain();
      const inactive = await createTestTrain({ trainNumber: '54321', isActive: false });

      const notRunning = await request(app).get(
        `/api/trains/${train._id}/availability?date=${nextNonRunningDate(train)}`
      );
      const gone = await request(app).get(
        `/api/trains/${inactive._id}/availability?date=${nextRunningDate(inactive)}`
      );

      expect(notRunning.status).toBe(400);
      expect(gone.status).toBe(404);
    });

    it('returns 400 for a past date', async () => {
      const train = await createTestTrain();
      const res = await request(app).get(`/api/trains/${train._id}/availability?date=2020-01-01`);
      expect(res.status).toBe(400);
    });
  });

  describe('GET /api/trains/stations', () => {
    it('returns the distinct stations of active trains, sorted, cacheable by the browser', async () => {
      await createTestTrain();
      await createTestTrain({ trainNumber: '22222', source: 'Jaipur', destination: 'Delhi' });
      await createTestTrain({ trainNumber: '33333', source: 'Agra', destination: 'Pune', isActive: false });

      const res = await request(app).get('/api/trains/stations');

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual(['Delhi', 'Jaipur', 'Mumbai']);
      expect(res.headers['cache-control']).toBe('public, max-age=300');
    });
  });

  it('reports the server time of every response in a Server-Timing header', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['server-timing']).toMatch(/^app;desc="Patrigamini API";dur=\d+\.\d{2}$/);
  });
});
