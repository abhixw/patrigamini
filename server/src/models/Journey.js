const mongoose = require('mongoose');

// A journey of several trains booked together, all or nothing. Each train is an ordinary
// Booking (its own PNR, shown on that train's passenger chart) that points back here.
const journeySchema = new mongoose.Schema(
  {
    reference: {
      type: String,
      required: true,
      unique: true,
      match: [/^J\d{9}$/, 'Journey reference must be J followed by 9 digits'],
    },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // The day the passenger boards the first train: the last day the journey can be cancelled.
    boardingDate: { type: Date, required: true },
    classType: { type: String, enum: ['SL', '3A', '2A'], required: true },
    totalFare: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ['CONFIRMED', 'CANCELLED'], default: 'CONFIRMED' },
    cancelledAt: { type: Date },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Journey', journeySchema);
