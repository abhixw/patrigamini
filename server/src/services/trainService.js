const Train = require('../models/Train');
const SeatInventory = require('../models/SeatInventory');
const Booking = require('../models/Booking');
const Station = require('../models/Station');
const ApiError = require('../utils/ApiError');
const { toJourneyDate, getWeekday, today } = require('../utils/dateUtils');
const { rememberData, invalidateTimetable } = require('../utils/cache');
const { CACHE_TTL } = require('../config/constants');
const { seatsLeft } = require('../utils/trainRoute');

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
  'stops',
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
  await invalidateTimetable();
  return train;
};

// journeyDate is the day the train leaves its first stop; a passenger boarding further on
// may travel a day or more later (boardingDate), so either one being upcoming counts.
const hasUpcomingBookings = (trainId) =>
  Booking.exists({
    train: trainId,
    status: 'CONFIRMED',
    $or: [{ journeyDate: { $gte: today() } }, { boardingDate: { $gte: today() } }],
  });

const stationSequence = (train) => train.stops.map((stop) => stop.station.toLowerCase()).join('|');

// Load, change, save() instead of findByIdAndUpdate: save() runs ALL validators,
// including the hooks that rely on "this" being the document (route checks, stop sync).
//
// Changing WHICH stations a train calls at (adding, removing, renaming or reordering stops)
// is refused while it has upcoming confirmed bookings: those passengers booked between
// specific stations, and their seat counters are laid out per leg of the old route.
// Without upcoming bookings the change is allowed, and future seat counters are removed so
// they are rebuilt for the new route on the next booking. (Times, fares, seats and running
// days can still be changed at any time, as before.)
const updateTrain = async (id, data) => {
  const train = await getTrainById(id);
  const routeBefore = stationSequence(train);
  train.set(pickEditable(data));
  await train.validate(); // also brings the stops in line with the summary fields

  const routeChanged = stationSequence(train) !== routeBefore;
  if (routeChanged && (await hasUpcomingBookings(train._id))) {
    throw new ApiError(
      409,
      'This train has upcoming confirmed bookings, so its stations cannot change. ' +
        'Change times or fares instead, or add a new train.'
    );
  }

  await train.save();
  if (routeChanged) {
    await SeatInventory.deleteMany({ train: train._id, journeyDate: { $gte: today() } });
  }
  await invalidateTimetable();
  return train;
};

// A train with upcoming confirmed bookings cannot be deleted: those passengers would hold
// tickets for a train that no longer exists. The admin can set isActive = false instead.
const deleteTrain = async (id) => {
  const train = await getTrainById(id);

  if (await hasUpcomingBookings(train._id)) {
    throw new ApiError(
      409,
      'This train has upcoming confirmed bookings and cannot be deleted. Deactivate it instead.'
    );
  }

  await train.deleteOne();
  await SeatInventory.deleteMany({ train: train._id });
  await invalidateTimetable();
  return train;
};

// Adds the seats left per class to each train, from that date's seat counters.
// A seat for the whole route must be free on every leg, so it is the smallest leg count.
const withSeats = (trains, inventories, date) => {
  const seatsByKey = new Map(
    inventories.map((inv) => [`${inv.train}_${inv.classType}`, seatsLeft(inv.legs)])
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

// Place names a passenger can search for: every station active trains call at (intermediate
// stops included) and the city of each of those stations ("Bengaluru" covers KSR Bengaluru
// and Yesvantpur Jn in journey search). Used by the search form and AI search. Cached in Redis.
const getStationNames = async () => {
  const { value } = await rememberData('stations', CACHE_TTL.STATIONS, async () => {
    const [sources, destinations, stops] = await Promise.all([
      Train.distinct('source', { isActive: true }),
      Train.distinct('destination', { isActive: true }),
      Train.distinct('stops.station', { isActive: true }),
    ]);
    const stations = [...new Set([...sources, ...destinations, ...stops])];
    const cities = await Station.distinct('city', { name: { $in: stations } }).collation(CASE_INSENSITIVE);
    const names = new Map();
    [...stations, ...cities].forEach((name) => {
      if (!names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
    });
    return [...names.values()].sort();
  });
  return value;
};

module.exports = {
  searchTrains,
  getAvailability,
  getStationNames,
  listTrains, getTrainById, createTrain, updateTrain, deleteTrain };
