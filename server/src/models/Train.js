const mongoose = require('mongoose');

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const CLASS_TYPES = ['SL', '3A', '2A'];
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

const classSchema = new mongoose.Schema(
  {
    // "type" is a reserved word in Mongoose schemas, so it must be written in the
    // long form { type: String } or Mongoose would treat the whole object as a String.
    type: {
      type: String,
      required: [true, 'Class type is required'],
      enum: { values: CLASS_TYPES, message: 'Class type must be one of SL, 3A, 2A' },
    },
    totalSeats: {
      type: Number,
      required: [true, 'Total seats is required'],
      min: [1, 'Total seats must be at least 1'],
      max: [500, 'Total seats cannot exceed 500'],
      validate: {
        validator: Number.isInteger,
        message: 'Total seats must be a whole number',
      },
    },
    fare: {
      type: Number,
      required: [true, 'Fare is required'],
      min: [1, 'Fare must be at least 1'],
    },
  },
  { _id: false }
);

const trainSchema = new mongoose.Schema(
  {
    trainNumber: {
      type: String,
      required: [true, 'Train number is required'],
      // unique is NOT a validator: it creates a unique index in MongoDB.
      // Duplicates are rejected by the database with error code 11000 (handled as 409).
      unique: true,
      trim: true,
      match: [/^\d{5}$/, 'Train number must be exactly 5 digits'],
    },
    name: {
      type: String,
      required: [true, 'Train name is required'],
      trim: true,
      maxlength: [100, 'Train name cannot exceed 100 characters'],
    },
    source: {
      type: String,
      required: [true, 'Source is required'],
      trim: true,
    },
    destination: {
      type: String,
      required: [true, 'Destination is required'],
      trim: true,
    },
    departureTime: {
      type: String,
      required: [true, 'Departure time is required'],
      match: [TIME_REGEX, 'Departure time must be in HH:mm (24-hour) format'],
    },
    arrivalTime: {
      type: String,
      required: [true, 'Arrival time is required'],
      match: [TIME_REGEX, 'Arrival time must be in HH:mm (24-hour) format'],
    },
    runningDays: {
      type: [{ type: String, enum: { values: WEEKDAYS, message: 'Invalid running day' } }],
      validate: [
        { validator: (days) => days.length > 0, message: 'At least one running day is required' },
        {
          validator: (days) => new Set(days).size === days.length,
          message: 'Running days must not repeat',
        },
      ],
    },
    classes: {
      type: [classSchema],
      validate: [
        { validator: (classes) => classes.length > 0, message: 'At least one class is required' },
        {
          validator: (classes) => new Set(classes.map((c) => c.type)).size === classes.length,
          message: 'Each class type can appear only once',
        },
      ],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

// Cross-field rule. It uses "this" (the document), so it only runs on save()/create(),
// not on findByIdAndUpdate. That is why the update endpoint loads the train and calls save().
trainSchema.pre('validate', function checkRoute(next) {
  if (
    this.source &&
    this.destination &&
    this.source.trim().toLowerCase() === this.destination.trim().toLowerCase()
  ) {
    this.invalidate('destination', 'Source and destination must be different');
  }
  next();
});

// Case-insensitive matching ("delhi" = "Delhi") that can use an index. Queries must pass the
// same collation to use it. A /^delhi$/i regex, by contrast, can't use an index efficiently and
// scans every train, which gets slower as the network grows.
const CASE_INSENSITIVE = { locale: 'en', strength: 2 };
trainSchema.index({ source: 1, destination: 1 }, { collation: CASE_INSENSITIVE });

trainSchema.statics.CASE_INSENSITIVE = CASE_INSENSITIVE;
trainSchema.statics.WEEKDAYS = WEEKDAYS;
trainSchema.statics.CLASS_TYPES = CLASS_TYPES;

module.exports = mongoose.model('Train', trainSchema);
