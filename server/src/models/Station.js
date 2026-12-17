const mongoose = require('mongoose');
const { DEFAULT_TRANSFER_MINUTES, MAX_TRANSFER_MINUTES } = require('../config/constants');

// Station details used by journey search. Trains refer to stations by name (stops[].station),
// so a station name with no record here still works: it counts as its own city, with the
// default transfer time. Records add the city (a city can have several terminals, e.g.
// KSR Bengaluru and Yesvantpur) and how long a passenger needs to change trains there.
// Changing trains is only allowed at the SAME station: arriving at one terminal and leaving
// from another in the same city is never treated as a connection.
const stationSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Station name is required'],
      trim: true,
      maxlength: [50, 'Station name cannot exceed 50 characters'],
    },
    code: {
      type: String,
      required: [true, 'Station code is required'],
      trim: true,
      uppercase: true,
      match: [/^[A-Z]{2,5}$/, 'Station code must be 2 to 5 letters'],
    },
    city: {
      type: String,
      required: [true, 'City is required'],
      trim: true,
      maxlength: [50, 'City cannot exceed 50 characters'],
    },
    minTransferMinutes: {
      type: Number,
      default: DEFAULT_TRANSFER_MINUTES,
      min: [0, 'Transfer time cannot be negative'],
      max: [MAX_TRANSFER_MINUTES, `Transfer time cannot exceed ${MAX_TRANSFER_MINUTES} minutes`],
      validate: { validator: Number.isInteger, message: 'Transfer time must be a whole number' },
    },
  },
  { timestamps: true }
);

// Same case-insensitive matching as train stations (see the Train model).
const CASE_INSENSITIVE = { locale: 'en', strength: 2 };
stationSchema.index({ name: 1 }, { unique: true, collation: CASE_INSENSITIVE });
stationSchema.index({ code: 1 }, { unique: true });
stationSchema.index({ city: 1 }, { collation: CASE_INSENSITIVE });

module.exports = mongoose.model('Station', stationSchema);
