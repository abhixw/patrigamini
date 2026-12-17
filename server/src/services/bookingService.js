const Train = require('../models/Train');
const Booking = require('../models/Booking');
const SeatInventory = require('../models/SeatInventory');
const ApiError = require('../utils/ApiError');
const generatePnr = require('../utils/generatePnr');
const {
  toJourneyDate,
  getWeekday,
  isPastDate,
  isBeyondDays,
  today,
} = require('../utils/dateUtils');
const { BOOKING_WINDOW_DAYS } = require('../config/constants');
const { invalidateData } = require('../utils/cache');

const MAX_PNR_ATTEMPTS = 3;

// Write concerns. A durable write waits until MongoDB has flushed its journal to disk, which
// costs one disk sync (~9 ms on a laptop SSD). The journal is ONE ordered log, so when the LAST
// write of a request is flushed, every earlier write of that request is flushed with it.
// So intermediate writes don't wait (FAST_WRITE) and only the final write before we reply
// does (DURABLE_WRITE): one disk sync per booking instead of three, and by the time the
// client gets its answer, everything is still on disk.
// ('majority' waits for the journal on any server that has one; spelling out j: true would be
// rejected by servers without a journal, such as the in-memory test database.)
const FAST_WRITE = { w: 1, j: false };
const DURABLE_WRITE = { w: 'majority' };
const TRAIN_SUMMARY_FIELDS = 'trainNumber name source destination departureTime arrivalTime';

// The same fields as TRAIN_SUMMARY_FIELDS, from a train already in memory.
const trainSummary = (train) => ({
  _id: train._id,
  trainNumber: train.trainNumber,
  name: train.name,
  source: train.source,
  destination: train.destination,
  departureTime: train.departureTime,
  arrivalTime: train.arrivalTime,
});

// Creates the seat counter for this train/date/class if it doesn't exist yet.
// $setOnInsert only applies when the upsert INSERTS, so an existing counter is never reset.
const ensureInventory = async (filter, totalSeats) => {
  const upsert = () =>
    SeatInventory.updateOne(
      filter,
      { $setOnInsert: { availableSeats: totalSeats } },
      { upsert: true, writeConcern: FAST_WRITE }
    );

  try {
    await upsert();
  } catch (err) {
    // Two requests tried to insert the same counter at the same moment. The unique index let
    // only one win; the loser gets 11000. The document exists now, so one retry just matches it.
    if (err.code !== 11000) throw err;
    await upsert();
  }
};

// Saves the booking with a random PNR. If the PNR is already taken (duplicate key on pnr),
// try again with a new one, up to MAX_PNR_ATTEMPTS times.
const saveWithUniquePnr = async (data) => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      // The last write of the booking: it waits for the disk (see DURABLE_WRITE).
      const [booking] = await Booking.create([{ ...data, pnr: generatePnr() }], {
        writeConcern: DURABLE_WRITE,
      });
      return booking;
    } catch (err) {
      const pnrCollision = err.code === 11000 && err.keyPattern && err.keyPattern.pnr;
      if (!pnrCollision || attempt >= MAX_PNR_ATTEMPTS) throw err;
    }
  }
};

// A user may only reach their own bookings. The owner is part of the query itself, so another
// user's PNR simply isn't found (404). Returning 403 instead would confirm that the PNR exists.
const pnrFilter = (pnr, { userId, isAdmin }) => (isAdmin ? { pnr } : { pnr, user: userId });

const createBooking = async ({
  userId,
  trainId,
  journeyDate,
  classType,
  passengers,
  contactPhone,
}) => {
  // 1. Check the request makes sense for this train and date.
  const date = toJourneyDate(journeyDate);
  if (!date) throw new ApiError(400, 'Journey date must be a valid date in YYYY-MM-DD format');
  if (isPastDate(date)) throw new ApiError(400, 'Journey date cannot be in the past');
  if (isBeyondDays(date, BOOKING_WINDOW_DAYS)) {
    throw new ApiError(400, `Bookings open only ${BOOKING_WINDOW_DAYS} days in advance`);
  }

  const train = await Train.findById(trainId);
  if (!train || !train.isActive) throw new ApiError(404, 'Train not found');

  const trainClass = train.classes.find((cls) => cls.type === classType);
  if (!trainClass) throw new ApiError(400, `Class ${classType} is not available on this train`);

  const weekday = getWeekday(date);
  if (!train.runningDays.includes(weekday)) {
    throw new ApiError(400, `This train does not run on ${weekday}`);
  }

  const seats = passengers.length;
  const inventoryFilter = { train: train._id, journeyDate: date, classType };

  // 2. Reserve the seats ATOMICALLY. The check (availableSeats >= seats) and the decrement
  // happen in ONE database operation, so two requests can never both take the last seat.
  // "Read the count, check it in JS, then save" would let both requests read the same count
  // before either saves, and the train would be overbooked.
  const reserve = () =>
    SeatInventory.findOneAndUpdate(
      { ...inventoryFilter, availableSeats: { $gte: seats } },
      { $inc: { availableSeats: -seats } },
      { new: true, writeConcern: FAST_WRITE }
    );

  let reserved = await reserve();
  if (!reserved) {
    // Either nobody has booked this train/date/class yet (no seat counter exists), or it is
    // full. Create the counter if it's missing and try once more. Doing this only when needed
    // saves a database round trip on every other booking.
    await ensureInventory(inventoryFilter, trainClass.totalSeats);
    reserved = await reserve();
  }
  if (!reserved) throw new ApiError(409, 'Not enough seats available');

  // Seat counts changed, so cached search results and stats are now out of date.
  await invalidateData();

  try {
    // 4 + 5. Fare is always calculated on the server; anything the client sent is ignored.
    const booking = await saveWithUniquePnr({
      user: userId,
      train: train._id,
      journeyDate: date,
      classType,
      passengers: passengers.map(({ name, age, gender }) => ({ name, age, gender })),
      contactPhone,
      totalFare: trainClass.fare * seats,
    });
    // The train is already loaded, so attach its summary instead of querying it again.
    return { ...booking.toJSON(), train: trainSummary(train) };
  } catch (err) {
    // 6. Saving failed after the seats were taken: give them back so they aren't lost.
    // (A standalone MongoDB has no multi-document transactions, so this is done by hand.)
    await SeatInventory.updateOne(
      inventoryFilter,
      { $inc: { availableSeats: seats } },
      { writeConcern: DURABLE_WRITE }
    );
    await invalidateData();
    throw err;
  }
};

const getBookingByPnr = async (pnr, requester) => {
  const booking = await Booking.findOne(pnrFilter(pnr, requester)).populate(
    'train',
    TRAIN_SUMMARY_FIELDS
  );
  if (!booking) throw new ApiError(404, 'PNR not found');
  return booking;
};

const cancelBooking = async (pnr, requester) => {
  // ATOMIC: only a booking that is still CONFIRMED (and not in the past) can match, and the
  // status changes in the same operation. If two cancel requests arrive together, only one
  // matches; the other gets null. So seats are returned exactly once.
  // With "find, check status, then save", both requests could see CONFIRMED and both would
  // give the seats back, creating seats out of nothing.
  const cancelled = await Booking.findOneAndUpdate(
    { ...pnrFilter(pnr, requester), status: 'CONFIRMED', journeyDate: { $gte: today() } },
    { $set: { status: 'CANCELLED', cancelledAt: new Date() } },
    { new: true, writeConcern: FAST_WRITE } // made durable by the seat update below
  );

  if (!cancelled) {
    // Nothing matched: work out why, to return the right error.
    const existing = await Booking.findOne(pnrFilter(pnr, requester));
    if (!existing) throw new ApiError(404, 'PNR not found');
    if (existing.status === 'CANCELLED') throw new ApiError(409, 'Booking is already cancelled');
    throw new ApiError(400, 'Cannot cancel a booking after the journey date');
  }

  await SeatInventory.updateOne(
    { train: cancelled.train, journeyDate: cancelled.journeyDate, classType: cancelled.classType },
    { $inc: { availableSeats: cancelled.passengers.length } },
    { writeConcern: DURABLE_WRITE } // last write: flushes the cancellation above with it
  );
  await invalidateData();

  return cancelled.populate('train', TRAIN_SUMMARY_FIELDS);
};

// "My bookings": the signed-in user's bookings, newest first.
const getBookingsForUser = (userId) =>
  Booking.find({ user: userId }).sort({ createdAt: -1 }).populate('train', TRAIN_SUMMARY_FIELDS);

// Passenger chart for one train on one date, oldest booking first. Includes cancelled
// bookings so the admin sees the full history; the status column tells them apart.
const getPassengerChart = async ({ trainId, date }) =>
  Booking.find({ train: trainId, journeyDate: toJourneyDate(date) })
    .sort({ createdAt: 1 })
    .populate('train', TRAIN_SUMMARY_FIELDS)
    .populate('user', 'name email');

module.exports = {
  createBooking,
  getBookingByPnr,
  getBookingsForUser,
  cancelBooking,
  getPassengerChart,
  TRAIN_SUMMARY_FIELDS,
};
