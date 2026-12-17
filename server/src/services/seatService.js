const SeatInventory = require('../models/SeatInventory');

// Seat counters per leg (see the SeatInventory model). Both the single-train booking and the
// multi-train journey booking reserve and release seats only through these functions.
//
// `options` is passed to MongoDB as is: a writeConcern for a standalone write, or a session
// when the call is part of a transaction (a transaction sets its own write concern).

// { 'legs.2': { $gte: 3 }, 'legs.3': { $gte: 3 } } for legs 2..3 and 3 seats.
const legsAtLeast = (from, to, seats) => {
  const condition = {};
  for (let leg = from; leg < to; leg += 1) condition[`legs.${leg}`] = { $gte: seats };
  return condition;
};

const legsChangedBy = (from, to, delta) => {
  const change = {};
  for (let leg = from; leg < to; leg += 1) change[`legs.${leg}`] = delta;
  return change;
};

// Creates the counter for this train/date/class if it doesn't exist yet, with every leg free.
// $setOnInsert only applies when the upsert INSERTS, so an existing counter is never reset.
const ensureInventory = async (filter, legCount, totalSeats, options) => {
  const upsert = () =>
    SeatInventory.updateOne(
      filter,
      { $setOnInsert: { legs: Array(legCount).fill(totalSeats) } },
      { upsert: true, ...options }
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

// Takes `seats` seats on legs from..to-1, ATOMICALLY: the check (every leg has enough) and the
// decrement happen in ONE update of ONE document, so two requests can never both take the last
// seat of a leg. Returns the updated counter, or null if any leg is short or there is no
// counter yet.
// `legs: { $size }` guards against a counter built for a different route length; such a
// counter is never booked from (the train service removes them when a route changes).
const takeSeats = ({ filter, legCount, from, to, seats }, options = {}) =>
  SeatInventory.findOneAndUpdate(
    { ...filter, legs: { $size: legCount }, ...legsAtLeast(from, to, seats) },
    { $inc: legsChangedBy(from, to, -seats) },
    { new: true, ...options }
  );

// takeSeats, creating the counter on first use. Trying the update first and creating the
// counter only when nothing matched saves a round trip on every booking after the first.
// Not for transactions: there a duplicate insert aborts the whole transaction, so the journey
// booking creates its counters beforehand (ensureInventory) and then uses takeSeats.
const reserveSeats = async (request, options = {}) => {
  const reserved = await takeSeats(request, options);
  if (reserved) return reserved;
  await ensureInventory(request.filter, request.legCount, request.totalSeats, options);
  return takeSeats(request, options);
};

// Gives `seats` seats back on legs from..to-1. Without `to`, on every leg to the end of the
// route (a full-route booking), worked out by the database from the counter itself.
const releaseSeats = ({ filter, from = 0, to = null, seats }, options = {}) => {
  if (to !== null) {
    return SeatInventory.updateOne(filter, { $inc: legsChangedBy(from, to, seats) }, options);
  }
  // Update pipeline: legs[i] + seats for every i >= from. Still one atomic update.
  return SeatInventory.updateOne(
    filter,
    [
      {
        $set: {
          legs: {
            $map: {
              input: { $range: [0, { $size: '$legs' }] },
              as: 'i',
              in: {
                $add: [
                  { $arrayElemAt: ['$legs', '$$i'] },
                  { $cond: [{ $gte: ['$$i', from] }, seats, 0] },
                ],
              },
            },
          },
        },
      },
    ],
    options
  );
};

module.exports = { takeSeats, reserveSeats, releaseSeats, ensureInventory };
