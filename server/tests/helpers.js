const Train = require('../src/models/Train');
const { todayUtc, addDays, getWeekday, formatJourneyDate } = require('../src/utils/dateUtils');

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
    const date = addDays(todayUtc(), i);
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

module.exports = {
  trainData,
  createTestTrain,
  nextRunningDate,
  nextNonRunningDate,
  passengers,
  bookingData,
};
