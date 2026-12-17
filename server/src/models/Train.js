const mongoose = require('mongoose');
const {
  TIME_REGEX,
  MAX_DAY_OFFSET,
  synthesizeStops,
  validateStops,
} = require('../utils/trainRoute');

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const CLASS_TYPES = ['SL', '3A', '2A'];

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

// Cumulative fare from the first stop, per class (see utils/trainRoute.js).
const stopFareField = { type: Number, min: [0, 'Fare cannot be negative'] };

// One stop on the route. The array order is the stop sequence; the halt length is derived
// from the two times, so it isn't stored twice.
const stopSchema = new mongoose.Schema(
  {
    station: {
      type: String,
      required: [true, 'Station is required'],
      trim: true,
      maxlength: [50, 'Station cannot exceed 50 characters'],
    },
    arrivalTime: { type: String, match: [TIME_REGEX, 'Arrival time must be in HH:mm (24-hour) format'] },
    departureTime: {
      type: String,
      match: [TIME_REGEX, 'Departure time must be in HH:mm (24-hour) format'],
    },
    dayOffset: {
      type: Number,
      default: 0,
      min: [0, 'Day offset cannot be negative'],
      max: [MAX_DAY_OFFSET, `Day offset cannot exceed ${MAX_DAY_OFFSET}`],
      validate: { validator: Number.isInteger, message: 'Day offset must be a whole number' },
    },
    fares: { SL: stopFareField, '3A': stopFareField, '2A': stopFareField },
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
    // The full route, in order. source, destination, departureTime, arrivalTime and the
    // classes' fares above describe its first and last stop, so everything that only needs
    // "from A to B" (search, lists, the admin form, old API clients) keeps working unchanged.
    stops: { type: [stopSchema], default: [] },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

const ROUTE_FIELDS = ['source', 'destination', 'departureTime', 'arrivalTime'];

// The first/last-stop summary of a list of stops.
const summaryOf = (stops) => {
  const first = stops[0];
  const last = stops[stops.length - 1];
  return {
    source: first.station,
    destination: last.station,
    departureTime: first.departureTime,
    arrivalTime: last.arrivalTime,
  };
};

// A simple (two-stop) train edited the simple way: carry the change into its two stops.
// A dayOffset set explicitly (say, a 2-day run) is kept unless one of the times changes.
const syncSimpleRoute = (train) => {
  const stops = synthesizeStops(train);
  if (!stops) return; // malformed fields: the field validators report them
  if (train.stops.length === 2 && !train.isModified('departureTime') && !train.isModified('arrivalTime')) {
    stops[1].dayOffset = train.stops[1].dayOffset;
  }
  train.stops = stops;
};

// Keeps the stops and the summary fields consistent. Runs before validation, so derived
// values (like the classes' fares of a multi-stop train) exist before "required" is checked.
// - stops given or changed: they are the source of truth; check them and derive the summary.
// - otherwise, a simple train edited the simple way: rebuild its two stops from the fields.
// - otherwise, a train with intermediate stops edited the simple way: the summary must still
//   match its stops (renaming or retiming it there would silently disagree with the stops).
trainSchema.pre('validate', function syncStops(next) {
  const classTypes = (this.classes || []).map((cls) => cls.type);
  const stopsGiven = this.stops.length > 0 && (this.isNew || this.isModified('stops'));

  if (stopsGiven) {
    const errors = validateStops(this.stops, classTypes);
    errors.forEach(({ path, message }) => this.invalidate(path, message));
    if (errors.length === 0) {
      this.set(summaryOf(this.stops));
      const last = this.stops[this.stops.length - 1];
      this.classes.forEach((cls) => {
        cls.fare = last.fares[cls.type];
      });
    }
    return next();
  }

  const changed = this.isNew || ROUTE_FIELDS.some((f) => this.isModified(f)) || this.isModified('classes');
  if (!changed) return next();

  if (this.stops.length <= 2) {
    syncSimpleRoute(this);
    return next();
  }

  const summary = summaryOf(this.stops);
  ROUTE_FIELDS.forEach((field) => {
    if (this.isModified(field) && this[field] !== summary[field]) {
      this.invalidate(field, `This train has intermediate stops: change ${field} through its stops`);
    }
  });
  const last = this.stops[this.stops.length - 1];
  this.classes.forEach((cls, i) => {
    if (!this.stops.every((stop) => stop.fares && typeof stop.fares[cls.type] === 'number')) {
      this.invalidate(`classes.${i}.type`, `Add a ${cls.type} fare to every stop first`);
    } else if (cls.fare !== last.fares[cls.type]) {
      this.invalidate(
        `classes.${i}.fare`,
        'This train has intermediate stops: its fares are set per stop'
      );
    }
  });
  return next();
});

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
