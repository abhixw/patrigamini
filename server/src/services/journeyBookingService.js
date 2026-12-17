// Booking a journey of several trains in one step: every train is booked, or none is.
//
// A single train lives in one seat counter, so one atomic update is enough (bookingService).
// Several trains mean several documents, so this uses a MongoDB transaction, which needs a
// replica set. On a standalone server it is refused up front with a clear message.

const Journey = require('../models/Journey');
const Booking = require('../models/Booking');
const ApiError = require('../utils/ApiError');
const generatePnr = require('../utils/generatePnr');
const { generateJourneyReference } = require('../utils/generatePnr');
const { toJourneyDate, today } = require('../utils/dateUtils');
const { inTransaction, supportsTransactions } = require('../utils/transaction');
const { invalidateData } = require('../utils/cache');
const { checkJourney } = require('./journeyService');
const { ensureInventory, takeSeats, releaseSeats } = require('./seatService');
const { trainSummary, TRAIN_SUMMARY_FIELDS } = require('./bookingService');

const MAX_ID_ATTEMPTS = 3;

const requireTransactions = async () => {
  if (!(await supportsTransactions())) {
    throw new ApiError(
      503,
      'This server cannot book or cancel several trains in one step (its database has no transactions). Please book each train separately.'
    );
  }
};

const counterOf = (segment) => ({
  train: segment.train._id,
  journeyDate: segment.runDate,
  classType: segment.classType,
});

// Stops the booking if the journey can't be made (400) or a train is full (409).
const assertBookable = (quote) => {
  if (quote.bookable) return;
  const details = quote.problems.map((message) => ({ path: 'segments', message }));
  if (quote.connections.some((c) => !c.ok)) {
    throw new ApiError(400, 'These trains do not connect', details);
  }
  throw new ApiError(409, 'Not enough seats on every train. Nothing was booked.', details);
};

const present = (journey, bookings) => ({
  ...journey,
  bookings,
  from: bookings[0].fromStation,
  to: bookings[bookings.length - 1].toStation,
  passengers: bookings[0].passengers,
  contactPhone: bookings[0].contactPhone,
});

const bookInOneStep = (request, { userId, classType, passengers, contactPhone }) =>
  inTransaction(async (session) => {
    // 1. Check everything again on the data this transaction sees.
    const { segments, quote } = await checkJourney(request, session);
    assertBookable(quote);

    // 2. Take the seats, train by train. The last word is takeSeats' own condition, not the
    // check above; returning null aborts the transaction and gives back every earlier train.
    for (const segment of segments) {
      const taken = await takeSeats(
        {
          filter: counterOf(segment),
          legCount: segment.legs,
          from: segment.fromStop,
          to: segment.toStop,
          seats: passengers.length,
        },
        { session }
      );
      if (!taken) throw new ApiError(409, 'Not enough seats on every train. Nothing was booked.');
    }

    // 3. One Journey and one Booking (with its own PNR) per train.
    const [journey] = await Journey.create(
      [
        {
          reference: generateJourneyReference(),
          user: userId,
          boardingDate: segments[0].boardingDate,
          classType,
          totalFare: quote.totalFare,
        },
      ],
      { session }
    );
    const bookings = await Booking.create(
      segments.map((segment, index) => ({
        pnr: generatePnr(),
        user: userId,
        train: segment.train._id,
        journeyDate: segment.runDate,
        boardingDate: segment.boardingDate,
        fromStop: segment.fromStop,
        toStop: segment.toStop,
        fromStation: segment.fromStation,
        toStation: segment.toStation,
        departureTime: segment.departureAt.time,
        arrivalTime: segment.arrivalAt.time,
        arrivalDate: toJourneyDate(segment.arrivalAt.date),
        classType,
        passengers,
        contactPhone,
        totalFare: segment.fare * passengers.length,
        journey: journey._id,
        journeySegment: index,
        createdAt: journey.createdAt, // one moment for all, so lists keep them together
      })),
      { session, ordered: true } // one at a time: a transaction can't run writes in parallel
    );
    return present(
      journey.toJSON(),
      bookings.map((booking, i) => ({ ...booking.toJSON(), train: trainSummary(segments[i].train) }))
    );
  });

const bookJourney = async ({ userId, classType, segments: requested, passengers, contactPhone }) => {
  await requireTransactions();

  const traveller = {
    userId,
    classType,
    contactPhone,
    passengers: passengers.map(({ name, age, gender }) => ({ name, age, gender })),
  };
  const request = { classType, passengers: passengers.length, segments: requested };

  // Most failures are found here, without opening a transaction. Then make sure every seat
  // counter exists: creating one is harmless on its own (all seats free), but two
  // transactions inserting the same counter would abort each other.
  const { segments, quote } = await checkJourney(request);
  assertBookable(quote);
  await Promise.all(
    segments.map((s) => ensureInventory(counterOf(s), s.legs, s.trainClass.totalSeats, {}))
  );

  for (let attempt = 1; ; attempt += 1) {
    try {
      const journey = await bookInOneStep(request, traveller);
      await invalidateData();
      return journey;
    } catch (err) {
      // A PNR or reference already taken: the transaction was undone, so run it again with new ones.
      const idTaken = err.code === 11000 && err.keyPattern && (err.keyPattern.pnr || err.keyPattern.reference);
      if (!idTaken || attempt >= MAX_ID_ATTEMPTS) throw err;
    }
  }
};

// The owner is part of the query, so another user's journey simply isn't found (404).
const referenceFilter = (reference, { userId, isAdmin }) =>
  isAdmin ? { reference } : { reference, user: userId };

const getJourney = async (reference, requester) => {
  const journey = await Journey.findOne(referenceFilter(reference, requester)).lean();
  if (!journey) throw new ApiError(404, 'Journey not found');
  const bookings = await Booking.find({ journey: journey._id })
    .sort({ journeySegment: 1 })
    .populate('train', TRAIN_SUMMARY_FIELDS)
    .lean();
  return present(journey, bookings);
};

// Cancels every train of the journey and gives all their seats back, or changes nothing. Only
// a journey that is still CONFIRMED matches; if two cancel requests arrive together, MongoDB
// lets one through and the other re-runs, finds it cancelled, and returns no seats.
const cancelJourney = async (reference, requester) => {
  await requireTransactions();

  await inTransaction(async (session) => {
    const cancelled = { status: 'CANCELLED', cancelledAt: new Date() };
    const filter = referenceFilter(reference, requester);
    const journey = await Journey.findOneAndUpdate(
      { ...filter, status: 'CONFIRMED', boardingDate: { $gte: today() } },
      { $set: cancelled },
      { new: true, session }
    );
    if (!journey) {
      const existing = await Journey.findOne(filter).session(session);
      if (!existing) throw new ApiError(404, 'Journey not found');
      if (existing.status === 'CANCELLED') throw new ApiError(409, 'Journey is already cancelled');
      throw new ApiError(400, 'Cannot cancel a journey after it has started');
    }

    const bookings = await Booking.find({ journey: journey._id }).session(session).lean();
    await Booking.updateMany({ journey: journey._id }, { $set: cancelled }, { session });
    for (const booking of bookings) {
      await releaseSeats(
        {
          filter: { train: booking.train, journeyDate: booking.journeyDate, classType: booking.classType },
          from: booking.fromStop,
          to: booking.toStop,
          seats: booking.passengers.length,
        },
        { session }
      );
    }
  });
  await invalidateData();
  return getJourney(reference, requester);
};

module.exports = { bookJourney, getJourney, cancelJourney };
