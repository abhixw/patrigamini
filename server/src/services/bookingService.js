const Train = require('../models/Train');
const Booking = require('../models/Booking');
const ApiError = require('../utils/ApiError');
const generatePnr = require('../utils/generatePnr');
const {
  toJourneyDate,
  isPastDate,
  isBeyondDays,
  today,
} = require('../utils/dateUtils');
const { BOOKING_WINDOW_DAYS } = require('../config/constants');
const { invalidateData } = require('../utils/cache');
const { reserveSeats, releaseSeats } = require('./seatService');
const { resolveSegment } = require('./segmentService');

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

// journeyDate is the date the passenger boards. from / to (station names) are optional: left
// out, the booking covers the whole route, as before partial-route booking existed.
const createBooking = async ({
  userId,
  trainId,
  journeyDate,
  from,
  to,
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

  // Stations on the route and in order, the class exists, the train runs that day; the fare
  // and the run date (the day it leaves its first stop) for this stretch.
  const segment = resolveSegment(train, { boardingDate: date, from, to, classType });
  const { trainClass, runDate, fromStop, toStop, legs } = segment;

  const seats = passengers.length;
  const inventoryFilter = { train: train._id, journeyDate: runDate, classType };

  // 2. Reserve the seats ATOMICALLY on every leg travelled (fromStop to toStop). The check
  // (seats >= needed on each leg) and the decrement happen in ONE database operation, so two
  // requests can never both take the last seat. "Read the count, check it in JS, then save"
  // would let both requests read the same count before either saves, and the train would be
  // overbooked. Legs outside the stretch are untouched: those seats stay on sale.
  const reserved = await reserveSeats(
    { filter: inventoryFilter, legCount: legs, totalSeats: trainClass.totalSeats, from: fromStop, to: toStop, seats },
    { writeConcern: FAST_WRITE }
  );
  if (!reserved) throw new ApiError(409, 'Not enough seats available');

  // Seat counts changed, so cached search results and stats are now out of date.
  await invalidateData();

  try {
    // 3. Fare is always calculated on the server; anything the client sent is ignored.
    const booking = await saveWithUniquePnr({
      user: userId,
      train: train._id,
      journeyDate: runDate,
      boardingDate: date,
      fromStop,
      toStop,
      fromStation: segment.fromStation,
      toStation: segment.toStation,
      departureTime: segment.departureAt.time,
      arrivalTime: segment.arrivalAt.time,
      arrivalDate: toJourneyDate(segment.arrivalAt.date),
      classType,
      passengers: passengers.map(({ name, age, gender }) => ({ name, age, gender })),
      contactPhone,
      totalFare: segment.fare * seats,
    });
    // The train is already loaded, so attach its summary instead of querying it again.
    return { ...booking.toJSON(), train: trainSummary(train) };
  } catch (err) {
    // 4. Saving failed after the seats were taken: give them back so they aren't lost.
    // (This single-train path also runs on a standalone MongoDB, which has no multi-document
    // transactions, so the compensation is done by hand.)
    await releaseSeats(
      { filter: inventoryFilter, from: fromStop, to: toStop, seats },
      { writeConcern: DURABLE_WRITE }
    );
    await invalidateData();
    throw err;
  }
};

const getBookingByPnr = async (pnr, requester) => {
  const booking = await Booking.findOne(pnrFilter(pnr, requester))
    .populate('train', TRAIN_SUMMARY_FIELDS)
    .populate('journey', 'reference');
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
    {
      ...pnrFilter(pnr, requester),
      status: 'CONFIRMED',
      journey: null, // one train of a journey is only cancelled with the whole journey
      // Not after the day the passenger boards (older bookings: boards on journeyDate).
      $or: [
        { boardingDate: { $gte: today() } },
        { boardingDate: { $exists: false }, journeyDate: { $gte: today() } },
      ],
    },
    { $set: { status: 'CANCELLED', cancelledAt: new Date() } },
    { new: true, writeConcern: FAST_WRITE } // made durable by the seat update below
  );

  if (!cancelled) {
    // Nothing matched: work out why, to return the right error.
    const existing = await Booking.findOne(pnrFilter(pnr, requester)).populate('journey', 'reference');
    if (!existing) throw new ApiError(404, 'PNR not found');
    if (existing.status === 'CANCELLED') throw new ApiError(409, 'Booking is already cancelled');
    if (existing.journey) {
      throw new ApiError(409, `This train is part of journey ${existing.journey.reference}. Cancel the whole journey instead.`);
    }
    throw new ApiError(400, 'Cannot cancel a booking after the journey date');
  }

  // The legs this booking held get the seats back. Older bookings cover the whole route:
  // every leg from the first (the counter knows how many legs it has).
  await releaseSeats(
    {
      filter: { train: cancelled.train, journeyDate: cancelled.journeyDate, classType: cancelled.classType },
      from: cancelled.fromStop ?? 0,
      to: cancelled.toStop ?? null,
      seats: cancelled.passengers.length,
    },
    { writeConcern: DURABLE_WRITE } // last write: flushes the cancellation above with it
  );
  await invalidateData();

  return cancelled.populate('train', TRAIN_SUMMARY_FIELDS);
};

// "My bookings": the signed-in user's bookings, newest first (the trains of one journey are
// created at the same moment, and stay in travel order).
const getBookingsForUser = (userId) =>
  Booking.find({ user: userId })
    .sort({ createdAt: -1, journeySegment: 1 })
    .populate('train', TRAIN_SUMMARY_FIELDS)
    .populate('journey', 'reference');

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
  trainSummary,
  TRAIN_SUMMARY_FIELDS,
};
