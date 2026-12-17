// Proves that the API never overbooks.
// Sets one train/date/class to exactly SEATS seats, then fires REQUESTS bookings at the
// running server at the same moment. Exactly SEATS must succeed and the rest must get 409.
//
// Usage: start the server (npm run dev), then run: npm run concurrency
require('dotenv').config();
const mongoose = require('mongoose');
const Train = require('../src/models/Train');
const Booking = require('../src/models/Booking');
const SeatInventory = require('../src/models/SeatInventory');
const { today, addDays, getWeekday, formatJourneyDate } = require('../src/utils/dateUtils');
const { invalidateDataStandalone } = require('../src/utils/cache');

const API_URL = process.env.API_URL || `http://localhost:${process.env.PORT || 5050}/api`;
const SEATS = 2;
const REQUESTS = 10;

const nextRunningDate = (train) => {
  for (let i = 1; i <= 7; i += 1) {
    const date = addDays(today(), i);
    if (train.runningDays.includes(getWeekday(date))) return date;
  }
  throw new Error(`Train ${train.trainNumber} has no running day`);
};

const bookOnePassenger = (train, classType, date, n) =>
  fetch(`${API_URL}/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      trainId: train._id.toString(),
      journeyDate: formatJourneyDate(date),
      classType,
      contactPhone: '9000000000',
      passengers: [{ name: `Load Test ${n}`, age: 30, gender: 'Other' }],
    }),
  }).then(async (res) => ({ status: res.status, body: await res.json() }));

const run = async () => {
  await mongoose.connect(process.env.MONGO_URI);

  const health = await fetch(`${API_URL}/health`).catch(() => null);
  if (!health || !health.ok) throw new Error(`API is not running at ${API_URL}. Start it with "npm run dev".`);

  const train = await Train.findOne({ isActive: true }).sort({ trainNumber: 1 });
  if (!train) throw new Error('No active trains. Run "npm run seed" first.');
  const classType = train.classes[0].type;
  const date = nextRunningDate(train);
  const inventoryFilter = { train: train._id, journeyDate: date, classType };

  // Remember the real seat count so it can be put back afterwards, then start from exactly SEATS.
  const original = await SeatInventory.findOne(inventoryFilter).lean();
  await SeatInventory.updateOne(inventoryFilter, { $set: { availableSeats: SEATS } }, { upsert: true });
  await invalidateDataStandalone();

  console.log(
    `Train ${train.trainNumber} ${train.name}, ${classType}, ${formatJourneyDate(date)}: ` +
      `${SEATS} seats left, sending ${REQUESTS} booking requests at the same time...\n`
  );

  const results = await Promise.all(
    Array.from({ length: REQUESTS }, (_, i) => bookOnePassenger(train, classType, date, i + 1))
  );

  const succeeded = results.filter((r) => r.status === 201);
  const conflicts = results.filter((r) => r.status === 409);
  const other = results.filter((r) => r.status !== 201 && r.status !== 409);
  const { availableSeats } = await SeatInventory.findOne(inventoryFilter);

  console.log(`  201 Created:  ${succeeded.length}  (PNRs: ${succeeded.map((r) => r.body.data.pnr).join(', ')})`);
  console.log(`  409 Conflict: ${conflicts.length}`);
  if (other.length) console.log(`  Other:        ${other.map((r) => r.status).join(', ')}`);
  console.log(`  Seats left:   ${availableSeats}\n`);

  const passed = succeeded.length === SEATS && conflicts.length === REQUESTS - SEATS && availableSeats === 0;
  console.log(passed ? 'PASS: no overbooking.' : 'FAIL: overbooking or unexpected result!');

  // Clean up: remove the test bookings and restore the seat count exactly as it was.
  await Booking.deleteMany({ pnr: { $in: succeeded.map((r) => r.body.data.pnr) } });
  if (original) {
    await SeatInventory.updateOne(inventoryFilter, { $set: { availableSeats: original.availableSeats } });
  } else {
    await SeatInventory.deleteOne(inventoryFilter);
  }
  await invalidateDataStandalone();

  return passed;
};

run()
  .then(async (passed) => {
    await mongoose.disconnect();
    process.exit(passed ? 0 : 1);
  })
  .catch(async (err) => {
    console.error('Concurrency test failed to run:', err.message);
    await mongoose.disconnect();
    process.exit(1);
  });
