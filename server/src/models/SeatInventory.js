const mongoose = require('mongoose');

// One document per train + journey date + class. It holds the live seat count that
// bookings reserve from atomically.
const seatInventorySchema = new mongoose.Schema(
  {
    train: { type: mongoose.Schema.Types.ObjectId, ref: 'Train', required: true },
    journeyDate: { type: Date, required: true },
    classType: { type: String, enum: ['SL', '3A', '2A'], required: true },
    availableSeats: { type: Number, required: true, min: [0, 'Seats cannot go below 0'] },
  },
  { timestamps: true }
);

// UNIQUE: there can never be two counters for the same train/date/class. If there were,
// two bookings could each reserve from a different copy and the train would be overbooked.
seatInventorySchema.index({ train: 1, journeyDate: 1, classType: 1 }, { unique: true });

module.exports = mongoose.model('SeatInventory', seatInventorySchema);
