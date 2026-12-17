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

// A train with intermediate stops (A -> B -> C -> D, three legs), given the stops way:
// source, destination, times and class fares are derived from the stops.
const multiStopTrainData = (overrides = {}) => ({
  trainNumber: '23456',
  name: 'Multi Stop Express',
  runningDays: ['Mon', 'Wed', 'Fri'],
  classes: [
    { type: 'SL', totalSeats: 5 },
    { type: '3A', totalSeats: 3 },
  ],
  stops: [
    { station: 'Alpha', departureTime: '22:00', dayOffset: 0, fares: { SL: 0, '3A': 0 } },
    { station: 'Bravo', arrivalTime: '23:50', departureTime: '00:10', dayOffset: 0, fares: { SL: 100, '3A': 300 } },
    { station: 'Charlie', arrivalTime: '06:00', departureTime: '06:15', dayOffset: 1, fares: { SL: 250, '3A': 700 } },
    { station: 'Delta', arrivalTime: '09:30', dayOffset: 1, fares: { SL: 400, '3A': 1000 } },
  ],
  ...overrides,
});

const createMultiStopTrain = (overrides) => Train.create(multiStopTrainData(overrides));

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
  multiStopTrainData,
  createMultiStopTrain,
  nextRunningDate,
  nextNonRunningDate,
  passengers,
  bookingData,
};
