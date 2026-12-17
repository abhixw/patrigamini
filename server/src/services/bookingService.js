const Train = require('../models/Train');
const Booking = require('../models/Booking');
const SeatInventory = require('../models/SeatInventory');
const ApiError = require('../utils/ApiError');
const generatePnr = require('../utils/generatePnr');
const { toJourneyDate, getWeekday, isPastDate, isBeyondDays } = require('../utils/dateUtils');
const { BOOKING_WINDOW_DAYS } = require('../config/constants');

const MAX_PNR_ATTEMPTS = 3;
const TRAIN_SUMMARY_FIELDS = 'trainNumber name source destination departureTime arrivalTime';

// Creates the seat counter for this train/date/class if it doesn't exist yet.
// $setOnInsert only applies when the upsert INSERTS, so an existing counter is never reset.
const ensureInventory = async (filter, totalSeats) => {
  const upsert = () =>
    SeatInventory.updateOne(
      filter,
      { $setOnInsert: { availableSeats: totalSeats } },
      { upsert: true }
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
      return await Booking.create({ ...data, pnr: generatePnr() });
    } catch (err) {
      const pnrCollision = err.code === 11000 && err.keyPattern && err.keyPattern.pnr;
      if (!pnrCollision || attempt >= MAX_PNR_ATTEMPTS) throw err;
    }
  }
};

const createBooking = async ({ trainId, journeyDate, classType, passengers, contactPhone }) => {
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

  // 2. Make sure the seat counter exists.
  await ensureInventory(inventoryFilter, trainClass.totalSeats);

  // 3. Reserve the seats ATOMICALLY. The check (availableSeats >= seats) and the decrement
  // happen in ONE database operation, so two requests can never both take the last seat.
  // "Read the count, check it in JS, then save" would let both requests read the same count
  // before either saves, and the train would be overbooked.
  const reserved = await SeatInventory.findOneAndUpdate(
    { ...inventoryFilter, availableSeats: { $gte: seats } },
    { $inc: { availableSeats: -seats } },
    { new: true }
  );
  if (!reserved) throw new ApiError(409, 'Not enough seats available');

  try {
    // 4 + 5. Fare is always calculated on the server; anything the client sent is ignored.
    const booking = await saveWithUniquePnr({
      train: train._id,
      journeyDate: date,
      classType,
      passengers: passengers.map(({ name, age, gender }) => ({ name, age, gender })),
      contactPhone,
      totalFare: trainClass.fare * seats,
    });
    return booking.populate('train', TRAIN_SUMMARY_FIELDS);
  } catch (err) {
    // 6. Saving failed after the seats were taken: give them back so they aren't lost.
    // (A standalone MongoDB has no multi-document transactions, so this is done by hand.)
    await SeatInventory.updateOne(inventoryFilter, { $inc: { availableSeats: seats } });
    throw err;
  }
};

module.exports = { createBooking, TRAIN_SUMMARY_FIELDS };
