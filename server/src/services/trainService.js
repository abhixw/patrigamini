const Train = require('../models/Train');
const SeatInventory = require('../models/SeatInventory');
const Booking = require('../models/Booking');
const ApiError = require('../utils/ApiError');
const { toJourneyDate, getWeekday, today } = require('../utils/dateUtils');
const { rememberData, invalidateData } = require('../utils/cache');
const { CACHE_TTL } = require('../config/constants');

// Only these fields can be set by a client. Anything else in the body (_id, createdAt, ...)
// is ignored, which prevents mass assignment.
const EDITABLE_FIELDS = [
  'trainNumber',
  'name',
  'source',
  'destination',
  'departureTime',
  'arrivalTime',
  'runningDays',
  'classes',
  'isActive',
];

const pickEditable = (data) =>
  EDITABLE_FIELDS.reduce((result, key) => {
    if (data[key] !== undefined) result[key] = data[key];
    return result;
  }, {});

const { CASE_INSENSITIVE } = Train;

const listTrains = async ({ source, destination } = {}) => {
  const filter = {};
  if (source) filter.source = source.trim();
  if (destination) filter.destination = destination.trim();
  return Train.find(filter).collation(CASE_INSENSITIVE).sort({ trainNumber: 1 });
};

const getTrainById = async (id) => {
  const train = await Train.findById(id);
  if (!train) throw new ApiError(404, 'Train not found');
  return train;
};

const createTrain = async (data) => {
  const train = await Train.create(pickEditable(data));
  await invalidateData();
  return train;
};

// Load, change, save() instead of findByIdAndUpdate: save() runs ALL validators,
// including the source != destination hook that relies on "this" being the document.
const updateTrain = async (id, data) => {
  const train = await getTrainById(id);
  train.set(pickEditable(data));
  await train.save();
  await invalidateData();
  return train;
};

// A train with upcoming confirmed bookings cannot be deleted: those passengers would hold
// tickets for a train that no longer exists. The admin can set isActive = false instead.
const deleteTrain = async (id) => {
  const train = await getTrainById(id);

  const hasUpcomingBookings = await Booking.exists({
    train: train._id,
    status: 'CONFIRMED',
    journeyDate: { $gte: today() },
  });
  if (hasUpcomingBookings) {
    throw new ApiError(
      409,
      'This train has upcoming confirmed bookings and cannot be deleted. Deactivate it instead.'
    );
  }

  await train.deleteOne();
  await SeatInventory.deleteMany({ train: train._id });
  await invalidateData();
  return train;
};

// Adds the seats left per class to each train, from that date's seat counters.
const withSeats = (trains, inventories, date) => {
  const seatsByKey = new Map(
    inventories.map((inv) => [`${inv.train}_${inv.classType}`, inv.availableSeats])
  );
  return trains.map((train) => ({
    ...train,
    journeyDate: date,
    classes: train.classes.map((cls) => ({
      ...cls,
      // No counter yet means nobody has booked this class on this date: all seats are free.
      availableSeats: seatsByKey.get(`${train._id}_${cls.type}`) ?? cls.totalSeats,
    })),
  }));
};

// Trains from -> to that run on the date's weekday, with seats left per class.
// The query params are already validated by searchTrainRules.
const findTrainsWithSeats = async ({ from, to, date }) => {
  const journeyDate = toJourneyDate(date);

  // Exact, case-insensitive station match through the collation index (see the Train model).
  const trains = await Train.find({
    source: from.trim(),
    destination: to.trim(),
    isActive: true,
    runningDays: getWeekday(journeyDate), // matches if the array contains this weekday
  })
    .collation(CASE_INSENSITIVE)
    .sort({ departureTime: 1 })
    .lean();

  if (trains.length === 0) return [];

  // ONE query for all trains (instead of one per train, the "N+1 query" problem).
  const inventories = await SeatInventory.find({
    train: { $in: trains.map((t) => t._id) },
    journeyDate,
  }).lean();

  return withSeats(trains, inventories, date);
};

// Everything the booking page needs in ONE request: the train and its seats left on that date.
// (Before, the page loaded the train and then searched its whole route: two round trips in a row.)
// The train and the seat counters are read in parallel, and the result is cached like a search.
const getAvailability = async (id, date) => {
  const journeyDate = toJourneyDate(date);
  const { value, status } = await rememberData(`availability:${id}:${date}`, CACHE_TTL.SEARCH, async () => {
    const [train, inventories] = await Promise.all([
      Train.findById(id).lean(),
      SeatInventory.find({ train: id, journeyDate }).lean(),
    ]);
    if (!train || !train.isActive) throw new ApiError(404, 'Train not found');
    const weekday = getWeekday(journeyDate);
    if (!train.runningDays.includes(weekday)) {
      throw new ApiError(400, `This train does not run on ${weekday}`);
    }
    return withSeats([train], inventories, date)[0];
  });
  return { train: value, cacheStatus: status };
};

// Cached in Redis. The key uses lowercase names so "Delhi" and "DELHI" share one entry.
// Returns { trains, cacheStatus } where cacheStatus is HIT, MISS or OFF.
const searchTrains = async ({ from, to, date }) => {
  const key = `search:${from.trim().toLowerCase()}:${to.trim().toLowerCase()}:${date}`;
  const { value, status } = await rememberData(key, CACHE_TTL.SEARCH, () =>
    findTrainsWithSeats({ from, to, date })
  );
  return { trains: value, cacheStatus: status };
};

// Distinct station names of active trains (used by AI search). Cached in Redis.
const getStationNames = async () => {
  const { value } = await rememberData('stations', CACHE_TTL.STATIONS, async () => {
    const [sources, destinations] = await Promise.all([
      Train.distinct('source', { isActive: true }),
      Train.distinct('destination', { isActive: true }),
    ]);
    return [...new Set([...sources, ...destinations])].sort();
  });
  return value;
};

module.exports = {
  searchTrains,
  getAvailability,
  getStationNames,
  listTrains, getTrainById, createTrain, updateTrain, deleteTrain };
