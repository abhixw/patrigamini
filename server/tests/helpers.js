const bcrypt = require('bcryptjs');
const Train = require('../src/models/Train');
const User = require('../src/models/User');
const { PORTALS, signToken } = require('../src/utils/auth');
const { today, addDays, getWeekday, formatJourneyDate } = require('../src/utils/dateUtils');

const trainData = (overrides = {}) => ({
  trainNumber: '12345',
  name: 'Test Express',
  source: 'Delhi',
  destination: 'Mumbai',
  departureTime: '10:00',
  arrivalTime: '20:00',
  runningDays: ['Mon', 'Wed', 'Fri'],
  classes: [
    { type: 'SL', totalSeats: 5, fare: 300 },
    { type: '3A', totalSeats: 3, fare: 900 },
  ],
  ...overrides,
});

const createTestTrain = (overrides) => Train.create(trainData(overrides));

// First future date (from tomorrow) whose weekday does / doesn't match the train's running days.
const findDate = (train, runs) => {
  for (let i = 1; i <= 14; i += 1) {
    const date = addDays(today(), i);
    if (train.runningDays.includes(getWeekday(date)) === runs) return formatJourneyDate(date);
  }
  throw new Error('No matching date found in the next 14 days');
};

const nextRunningDate = (train) => findDate(train, true);
const nextNonRunningDate = (train) => findDate(train, false);

const passengers = (count) =>
  Array.from({ length: count }, (_, i) => ({ name: `Passenger ${i + 1}`, age: 30, gender: 'Male' }));

const bookingData = (train, overrides = {}) => ({
  trainId: train._id.toString(),
  journeyDate: nextRunningDate(train),
  classType: 'SL',
  passengers: passengers(1),
  contactPhone: '9876543210',
  ...overrides,
});

// --- Accounts and sessions ---------------------------------------------------------------
const TEST_PASSWORD = 'Password1';
// Hashed once (cost 4) and reused, so creating users doesn't slow every test down.
const TEST_PASSWORD_HASH = bcrypt.hashSync(TEST_PASSWORD, 4);
let userCounter = 0;

const createUser = (overrides = {}) => {
  userCounter += 1;
  return User.create({
    name: `Test User ${userCounter}`,
    email: `user${userCounter}@test.com`,
    passwordHash: TEST_PASSWORD_HASH,
    role: 'user',
    ...overrides,
  });
};

// The Cookie header a browser would send after this account logged in to that portal.
const cookieFor = (user, portal = user.role) => `${PORTALS[portal].cookie}=${signToken(user, portal)}`;

const userCookie = async (overrides) => cookieFor(await createUser(overrides), 'user');
const adminCookie = async (overrides) =>
  cookieFor(await createUser({ role: 'admin', ...overrides }), 'admin');

module.exports = {
  TEST_PASSWORD,
  createUser,
  cookieFor,
  userCookie,
  adminCookie,
  trainData,
  createTestTrain,
  nextRunningDate,
  nextNonRunningDate,
  passengers,
  bookingData,
};
