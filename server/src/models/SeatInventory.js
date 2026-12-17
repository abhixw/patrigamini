const mongoose = require('mongoose');

// One document per train + journey date + class: the live seat counts that bookings reserve
// from atomically. journeyDate is the day the train leaves its FIRST stop.
//
// legs[i] = seats still free between stop i and stop i+1. A passenger from stop a to stop b
// occupies legs a..b-1, so a seat freed by someone getting off at stop 3 can be sold again
// from stop 3 onwards. A two-stop train has one leg.
// Keeping every leg in ONE document means a booking checks and decrements all its legs in a
// single atomic update, exactly like the single counter this replaced.
const seatInventorySchema = new mongoose.Schema(
  {
    train: { type: mongoose.Schema.Types.ObjectId, ref: 'Train', required: true },
    journeyDate: { type: Date, required: true },
    classType: { type: String, enum: ['SL', '3A', '2A'], required: true },
    legs: {
      type: [{ type: Number, min: [0, 'Seats cannot go below 0'] }],
      validate: { validator: (legs) => legs.length > 0, message: 'A seat counter needs at least one leg' },
    },
  },
  { timestamps: true }
);

// UNIQUE: there can never be two counters for the same train/date/class. If there were,
// two bookings could each reserve from a different copy and the train would be overbooked.
seatInventorySchema.index({ train: 1, journeyDate: 1, classType: 1 }, { unique: true });

module.exports = mongoose.model('SeatInventory', seatInventorySchema);
