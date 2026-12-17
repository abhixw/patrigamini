const mongoose = require('mongoose');

const passengerSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Passenger name is required'],
      trim: true,
      maxlength: [50, 'Passenger name cannot exceed 50 characters'],
    },
    age: {
      type: Number,
      required: [true, 'Passenger age is required'],
      min: [1, 'Age must be at least 1'],
      max: [120, 'Age cannot exceed 120'],
      validate: { validator: Number.isInteger, message: 'Age must be a whole number' },
    },
    gender: {
      type: String,
      required: [true, 'Passenger gender is required'],
      enum: { values: ['Male', 'Female', 'Other'], message: 'Gender must be Male, Female or Other' },
    },
  },
  { _id: false }
);

const bookingSchema = new mongoose.Schema(
  {
    pnr: {
      type: String,
      required: true,
      unique: true,
      match: [/^\d{10}$/, 'PNR must be exactly 10 digits'],
    },
    // The account that made the booking. Users can only see and cancel their own bookings.
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    train: { type: mongoose.Schema.Types.ObjectId, ref: 'Train', required: true },
    // The date the train leaves its FIRST stop (its seat counters are kept per run date).
    journeyDate: { type: Date, required: true },
    // Where and when the passenger gets on and off. Bookings made before partial-route
    // booking existed have none of these: they cover the whole route, boarding on journeyDate.
    boardingDate: { type: Date },
    fromStop: { type: Number, min: 0 },
    toStop: { type: Number, min: 1 },
    fromStation: { type: String, trim: true },
    toStation: { type: String, trim: true },
    // The passenger's own times at fromStation and toStation (HH:mm), and the date they arrive.
    departureTime: { type: String },
    arrivalTime: { type: String },
    arrivalDate: { type: Date },
    classType: { type: String, enum: ['SL', '3A', '2A'], required: true },
    passengers: {
      type: [passengerSchema],
      validate: {
        validator: (list) => list.length >= 1 && list.length <= 6,
        message: 'A booking must have 1 to 6 passengers',
      },
    },
    totalFare: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ['CONFIRMED', 'CANCELLED'], default: 'CONFIRMED' },
    contactPhone: {
      type: String,
      required: [true, 'Contact phone is required'],
      match: [/^\d{10}$/, 'Contact phone must be exactly 10 digits'],
    },
    cancelledAt: { type: Date },
    // Only on a train booked as part of a multi-train journey: the journey, and this train's
    // place in it (0 = first). Such a booking is cancelled with its journey, never on its own.
    journey: { type: mongoose.Schema.Types.ObjectId, ref: 'Journey' },
    journeySegment: { type: Number, min: 0 },
  },
  { timestamps: true }
);

// Speeds up the passenger chart and the "does this train have upcoming bookings" check.
bookingSchema.index({ train: 1, journeyDate: 1 });
// Speeds up "My bookings" (newest first).
bookingSchema.index({ user: 1, createdAt: -1 });
// The trains of one journey, in order. Sparse: most bookings are not part of a journey.
bookingSchema.index({ journey: 1, journeySegment: 1 }, { sparse: true });

module.exports = mongoose.model('Booking', bookingSchema);
