const Train = require('../models/Train');
const SeatInventory = require('../models/SeatInventory');
const { synthesizeStops } = require('../utils/trainRoute');

// Data saved before trains had stops and seat counters had legs:
// - a train with no stops gets its two stops (source -> destination), built from its own fields;
// - a seat counter { availableSeats: n } becomes { legs: [n] } (those trains have one leg).
// Safe to run any number of times: it only touches documents still in the old shape.

const oldTrains = { $or: [{ stops: { $exists: false } }, { stops: { $size: 0 } }] };
const oldCounters = { legs: { $exists: false }, availableSeats: { $exists: true } };

const pendingRouteMigration = async () => {
  const [trains, counters] = await Promise.all([
    Train.collection.countDocuments(oldTrains),
    SeatInventory.collection.countDocuments(oldCounters),
  ]);
  return { trains, counters };
};

const migrateRouteStops = async () => {
  const trains = await Train.find(oldTrains);
  for (const train of trains) {
    train.stops = synthesizeStops(train);
    await train.save(); // full validation, like any other change
  }

  // Raw collection: the model no longer has an availableSeats field to read or unset.
  const counters = await SeatInventory.collection.updateMany(oldCounters, [
    { $set: { legs: ['$availableSeats'] } },
    { $unset: 'availableSeats' },
  ]);

  return { trains: trains.length, counters: counters.modifiedCount };
};

module.exports = { migrateRouteStops, pendingRouteMigration };
