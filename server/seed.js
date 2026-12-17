require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('./src/config/db');
const Train = require('./src/models/Train');
const Booking = require('./src/models/Booking');
const SeatInventory = require('./src/models/SeatInventory');
const { invalidateDataStandalone } = require('./src/utils/cache');

const DAILY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// Sample data inspired by real Indian routes. Timings and fares are approximate.
const trains = [
  {
    trainNumber: '12952',
    name: 'Mumbai Rajdhani Express',
    source: 'Delhi',
    destination: 'Mumbai',
    departureTime: '16:55',
    arrivalTime: '08:35',
    runningDays: DAILY,
    classes: [
      { type: '3A', totalSeats: 64, fare: 3150 },
      { type: '2A', totalSeats: 46, fare: 4350 },
    ],
  },
  {
    trainNumber: '12951',
    name: 'New Delhi Rajdhani Express',
    source: 'Mumbai',
    destination: 'Delhi',
    departureTime: '17:00',
    arrivalTime: '08:32',
    runningDays: DAILY,
    classes: [
      { type: '3A', totalSeats: 64, fare: 3150 },
      { type: '2A', totalSeats: 46, fare: 4350 },
    ],
  },
  {
    trainNumber: '12216',
    name: 'Garib Rath Express',
    source: 'Delhi',
    destination: 'Mumbai',
    departureTime: '08:40',
    arrivalTime: '07:00',
    runningDays: ['Tue', 'Thu', 'Sat'],
    classes: [{ type: '3A', totalSeats: 72, fare: 1450 }],
  },
  {
    trainNumber: '12302',
    name: 'Howrah Rajdhani Express',
    source: 'Delhi',
    destination: 'Kolkata',
    departureTime: '16:50',
    arrivalTime: '09:55',
    runningDays: DAILY,
    classes: [
      { type: '3A', totalSeats: 64, fare: 3050 },
      { type: '2A', totalSeats: 46, fare: 4200 },
    ],
  },
  {
    trainNumber: '12301',
    name: 'New Delhi Rajdhani Express',
    source: 'Kolkata',
    destination: 'Delhi',
    departureTime: '16:50',
    arrivalTime: '10:00',
    runningDays: DAILY,
    classes: [
      { type: '3A', totalSeats: 64, fare: 3050 },
      { type: '2A', totalSeats: 46, fare: 4200 },
    ],
  },
  {
    trainNumber: '12916',
    name: 'Ashram Express',
    source: 'Delhi',
    destination: 'Ahmedabad',
    departureTime: '15:20',
    arrivalTime: '07:40',
    runningDays: DAILY,
    classes: [
      { type: 'SL', totalSeats: 72, fare: 520 },
      { type: '3A', totalSeats: 64, fare: 1380 },
      { type: '2A', totalSeats: 46, fare: 1960 },
    ],
  },
  {
    trainNumber: '12958',
    name: 'Swarna Jayanti Rajdhani',
    source: 'Ahmedabad',
    destination: 'Delhi',
    departureTime: '17:40',
    arrivalTime: '07:30',
    runningDays: DAILY,
    classes: [
      { type: '3A', totalSeats: 64, fare: 2450 },
      { type: '2A', totalSeats: 46, fare: 3400 },
    ],
  },
  {
    trainNumber: '12956',
    name: 'Jaipur Mumbai Superfast',
    source: 'Jaipur',
    destination: 'Mumbai',
    departureTime: '14:10',
    arrivalTime: '05:50',
    runningDays: DAILY,
    classes: [
      { type: 'SL', totalSeats: 72, fare: 580 },
      { type: '3A', totalSeats: 64, fare: 1520 },
      { type: '2A', totalSeats: 46, fare: 2150 },
    ],
  },
  {
    trainNumber: '19414',
    name: 'Kolkata Ahmedabad Express',
    source: 'Kolkata',
    destination: 'Ahmedabad',
    departureTime: '23:55',
    arrivalTime: '13:20',
    runningDays: ['Mon', 'Fri'],
    classes: [
      { type: 'SL', totalSeats: 72, fare: 780 },
      { type: '3A', totalSeats: 64, fare: 2050 },
    ],
  },
  {
    trainNumber: '12414',
    name: 'Jaipur Delhi Intercity',
    source: 'Jaipur',
    destination: 'Delhi',
    departureTime: '06:00',
    arrivalTime: '10:40',
    runningDays: ['Mon', 'Wed', 'Fri', 'Sun'],
    classes: [
      { type: 'SL', totalSeats: 72, fare: 210 },
      { type: '3A', totalSeats: 64, fare: 560 },
    ],
  },
];

const seed = async () => {
  await connectDB();

  // Clear bookings and seat counters too: they reference trains that are about to be replaced.
  const [bookings, inventories, oldTrains] = await Promise.all([
    Booking.deleteMany({}),
    SeatInventory.deleteMany({}),
    Train.deleteMany({}),
  ]);
  const inserted = await Train.insertMany(trains);

  console.log(
    `Removed ${oldTrains.deletedCount} train(s), ${bookings.deletedCount} booking(s), ` +
      `${inventories.deletedCount} seat inventory record(s).`
  );
  await invalidateDataStandalone(); // cached searches/stats refer to the old data
  console.log(`Inserted ${inserted.length} train(s):`);
  inserted.forEach((t) => console.log(`  ${t.trainNumber}  ${t.name} (${t.source} -> ${t.destination})`));
};

seed()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    console.error('Seeding failed:', err.message);
    await mongoose.disconnect();
    process.exit(1);
  });
