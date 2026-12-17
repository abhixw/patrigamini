const Train = require('../models/Train');
const SeatInventory = require('../models/SeatInventory');
const Booking = require('../models/Booking');
const ApiError = require('../utils/ApiError');
const { exactMatchInsensitive } = require('../utils/regex');
const { toJourneyDate, getWeekday, todayUtc } = require('../utils/dateUtils');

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

const listTrains = async ({ source, destination } = {}) => {
  const filter = {};
  if (source) filter.source = exactMatchInsensitive(source);
  if (destination) filter.destination = exactMatchInsensitive(destination);
  return Train.find(filter).sort({ trainNumber: 1 });
};

const getTrainById = async (id) => {
  const train = await Train.findById(id);
  if (!train) throw new ApiError(404, 'Train not found');
  return train;
};

const createTrain = async (data) => Train.create(pickEditable(data));

// Load, change, save() instead of findByIdAndUpdate: save() runs ALL validators,
// including the source != destination hook that relies on "this" being the document.
const updateTrain = async (id, data) => {
  const train = await getTrainById(id);
  train.set(pickEditable(data));
  return train.save();
};

// A train with upcoming confirmed bookings cannot be deleted: those passengers would hold
// tickets for a train that no longer exists. The admin can set isActive = false instead.
const deleteTrain = async (id) => {
  const train = await getTrainById(id);

  const hasUpcomingBookings = await Booking.exists({
    train: train._id,
    status: 'CONFIRMED',
    journeyDate: { $gte: todayUtc() },
  });
  if (hasUpcomingBookings) {
    throw new ApiError(
      409,
      'This train has upcoming confirmed bookings and cannot be deleted. Deactivate it instead.'
    );
  }

  await train.deleteOne();
  await SeatInventory.deleteMany({ train: train._id });
  return train;
};

// Trains from -> to that run on the date's weekday, with seats left per class.
// The query params are already validated by searchTrainRules.
const searchTrains = async ({ from, to, date }) => {
  const journeyDate = toJourneyDate(date);

  const trains = await Train.find({
    source: exactMatchInsensitive(from),
    destination: exactMatchInsensitive(to),
    isActive: true,
    runningDays: getWeekday(journeyDate), // matches if the array contains this weekday
  })
    .sort({ departureTime: 1 })
    .lean();

  if (trains.length === 0) return [];

  // ONE query for all trains (instead of one per train, the "N+1 query" problem).
  const inventories = await SeatInventory.find({
    train: { $in: trains.map((t) => t._id) },
    journeyDate,
  }).lean();

  const seatsByKey = new Map(
    inventories.map((inv) => [`${inv.train}_${inv.classType}`, inv.availableSeats])
  );

  return trains.map((train) => ({
    ...train,
    journeyDate: date,
    classes: train.classes.map((cls) => ({
      ...cls,
      // No inventory yet means nobody has booked this class on this date: all seats are free.
      availableSeats: seatsByKey.get(`${train._id}_${cls.type}`) ?? cls.totalSeats,
    })),
  }));
};

module.exports = {
  searchTrains,
  listTrains, getTrainById, createTrain, updateTrain, deleteTrain };
