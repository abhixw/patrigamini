require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('./src/config/db');
const Train = require('./src/models/Train');
const Booking = require('./src/models/Booking');
const Journey = require('./src/models/Journey');
const SeatInventory = require('./src/models/SeatInventory');
const User = require('./src/models/User');
const Station = require('./src/models/Station');
const { hashPassword } = require('./src/services/authService');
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

// Stations with their city and the minutes a passenger needs to change trains there.
// Bengaluru and Mumbai each have two terminals: changing between terminals is NOT a connection.
const stations = [
  { name: 'KSR Bengaluru', code: 'SBC', city: 'Bengaluru', minTransferMinutes: 30 },
  { name: 'Yesvantpur Jn', code: 'YPR', city: 'Bengaluru', minTransferMinutes: 25 },
  { name: 'Hubballi Jn', code: 'UBL', city: 'Hubballi', minTransferMinutes: 20 },
  { name: 'Pune Jn', code: 'PUNE', city: 'Pune', minTransferMinutes: 30 },
  { name: 'Mumbai', code: 'MMCT', city: 'Mumbai', minTransferMinutes: 30 },
  { name: 'Bandra Terminus', code: 'BDTS', city: 'Mumbai', minTransferMinutes: 30 },
  { name: 'Vadodara Jn', code: 'BRC', city: 'Vadodara', minTransferMinutes: 20 },
  { name: 'Ahmedabad', code: 'ADI', city: 'Ahmedabad', minTransferMinutes: 30 },
  { name: 'Chittorgarh Jn', code: 'COR', city: 'Chittorgarh', minTransferMinutes: 15 },
  { name: 'Udaipur City', code: 'UDZ', city: 'Udaipur', minTransferMinutes: 20 },
  { name: 'Ajmer Jn', code: 'AII', city: 'Ajmer', minTransferMinutes: 20 },
  { name: 'Jaipur', code: 'JP', city: 'Jaipur', minTransferMinutes: 30 },
  { name: 'Delhi', code: 'NDLS', city: 'Delhi', minTransferMinutes: 45 },
  { name: 'Kolkata', code: 'HWH', city: 'Kolkata', minTransferMinutes: 45 },
];

// ---------------------------------------------------------------------------------------
// SIMULATED network (Bengaluru <-> Udaipur and nearby). Stations are real places; the trains,
// timetables, fares and seat counts are INVENTED for this demo, not real railway data.
// Each stop: [station, arrival, departure, dayOffset, { class: cumulative fare from origin }].
// It is laid out so journey search has real choices to make:
//  - the only direct train (06501) is all-AC and the most expensive, and runs Mon/Thu only;
//  - via Ahmedabad (06512 + 06531/06533) is cheaper, but 06512 runs Tue/Fri/Sun only;
//  - via Pune and Vadodara (06511 + 06513 + 06521) runs daily with two changes;
//  - 06511 reaches Mumbai Central at 17:00 and 06521 leaves Bandra Terminus at 19:00: the same
//    city but different terminals, so that is NOT a valid connection;
//  - Mumbai -> Ahmedabad (06523) leaves at 06:20, a long overnight wait after 06511.
// The other way, Udaipur -> Bengaluru, shows the usual problem of a smaller city:
//  - the only direct train (06502) runs Wed/Sat;
//  - Ahmedabad is close, with two trains a day from Udaipur (06532, 06534), and from there a
//    train to Bengaluru leaves every day (06515 or the faster, dearer 06516).
// ---------------------------------------------------------------------------------------
const stop = (station, arrivalTime, departureTime, dayOffset, fares) => ({
  station,
  ...(arrivalTime && { arrivalTime }),
  ...(departureTime && { departureTime }),
  dayOffset,
  fares,
});

const simulatedTrains = [
  {
    trainNumber: '06501',
    name: 'Bengaluru Udaipur Humsafar Express',
    runningDays: ['Mon', 'Thu'],
    classes: [{ type: '3A', totalSeats: 48 }],
    stops: [
      stop('KSR Bengaluru', null, '22:00', 0, { '3A': 0 }),
      stop('Hubballi Jn', '05:30', '05:40', 1, { '3A': 900 }),
      stop('Pune Jn', '15:00', '15:10', 1, { '3A': 1900 }),
      stop('Vadodara Jn', '03:30', '03:40', 2, { '3A': 2900 }),
      stop('Ahmedabad', '05:10', '05:30', 2, { '3A': 3100 }),
      stop('Udaipur City', '11:30', null, 2, { '3A': 3600 }),
    ],
  },
  {
    trainNumber: '06511',
    name: 'Bengaluru Mumbai Express',
    runningDays: DAILY,
    classes: [
      { type: 'SL', totalSeats: 72 },
      { type: '3A', totalSeats: 64 },
      { type: '2A', totalSeats: 46 },
    ],
    stops: [
      stop('KSR Bengaluru', null, '20:00', 0, { SL: 0, '3A': 0, '2A': 0 }),
      stop('Hubballi Jn', '03:30', '03:40', 1, { SL: 250, '3A': 650, '2A': 920 }),
      stop('Pune Jn', '13:00', '13:10', 1, { SL: 450, '3A': 1150, '2A': 1640 }),
      stop('Mumbai', '17:00', null, 1, { SL: 520, '3A': 1350, '2A': 1920 }),
    ],
  },
  {
    trainNumber: '06512',
    name: 'Yesvantpur Ahmedabad Express',
    runningDays: ['Tue', 'Fri', 'Sun'],
    classes: [
      { type: 'SL', totalSeats: 72 },
      { type: '3A', totalSeats: 64 },
    ],
    stops: [
      stop('Yesvantpur Jn', null, '09:00', 0, { SL: 0, '3A': 0 }),
      stop('Hubballi Jn', '15:30', '15:40', 0, { SL: 260, '3A': 680 }),
      stop('Pune Jn', '01:00', '01:10', 1, { SL: 470, '3A': 1200 }),
      stop('Vadodara Jn', '12:00', '12:10', 1, { SL: 640, '3A': 1680 }),
      stop('Ahmedabad', '14:00', null, 1, { SL: 680, '3A': 1780 }),
    ],
  },
  {
    trainNumber: '06513',
    name: 'Pune Vadodara Express',
    runningDays: DAILY,
    classes: [
      { type: 'SL', totalSeats: 72 },
      { type: '3A', totalSeats: 64 },
    ],
    stops: [
      stop('Pune Jn', null, '14:00', 0, { SL: 0, '3A': 0 }),
      stop('Vadodara Jn', '22:40', null, 0, { SL: 300, '3A': 780 }),
    ],
  },
  {
    trainNumber: '06521',
    name: 'Bandra Udaipur Express',
    runningDays: DAILY,
    classes: [
      { type: 'SL', totalSeats: 72 },
      { type: '3A', totalSeats: 64 },
      { type: '2A', totalSeats: 46 },
    ],
    stops: [
      stop('Bandra Terminus', null, '19:00', 0, { SL: 0, '3A': 0, '2A': 0 }),
      stop('Vadodara Jn', '23:45', '23:55', 0, { SL: 200, '3A': 520, '2A': 740 }),
      stop('Chittorgarh Jn', '07:30', '07:40', 1, { SL: 380, '3A': 980, '2A': 1390 }),
      stop('Udaipur City', '10:00', null, 1, { SL: 430, '3A': 1120, '2A': 1590 }),
    ],
  },
  {
    trainNumber: '06523',
    name: 'Mumbai Ahmedabad Intercity',
    runningDays: DAILY,
    classes: [
      { type: 'SL', totalSeats: 72 },
      { type: '3A', totalSeats: 64 },
    ],
    stops: [
      stop('Mumbai', null, '06:20', 0, { SL: 0, '3A': 0 }),
      stop('Vadodara Jn', '10:30', '10:35', 0, { SL: 180, '3A': 450 }),
      stop('Ahmedabad', '12:30', null, 0, { SL: 230, '3A': 560 }),
    ],
  },
  {
    trainNumber: '06531',
    name: 'Ahmedabad Udaipur Express',
    runningDays: DAILY,
    classes: [
      { type: 'SL', totalSeats: 72 },
      { type: '3A', totalSeats: 64 },
      { type: '2A', totalSeats: 46 },
    ],
    stops: [
      stop('Ahmedabad', null, '16:00', 0, { SL: 0, '3A': 0, '2A': 0 }),
      stop('Udaipur City', '21:30', null, 0, { SL: 190, '3A': 520, '2A': 740 }),
    ],
  },
  {
    trainNumber: '06533',
    name: 'Ahmedabad Udaipur Intercity',
    runningDays: DAILY,
    classes: [
      { type: 'SL', totalSeats: 72 },
      { type: '3A', totalSeats: 64 },
    ],
    stops: [
      stop('Ahmedabad', null, '06:00', 0, { SL: 0, '3A': 0 }),
      stop('Udaipur City', '11:30', null, 0, { SL: 170, '3A': 480 }),
    ],
  },
  {
    trainNumber: '06541',
    name: 'Jaipur Udaipur Express',
    runningDays: DAILY,
    classes: [
      { type: 'SL', totalSeats: 72 },
      { type: '3A', totalSeats: 64 },
      { type: '2A', totalSeats: 46 },
    ],
    stops: [
      stop('Jaipur', null, '23:00', 0, { SL: 0, '3A': 0, '2A': 0 }),
      stop('Ajmer Jn', '01:15', '01:20', 1, { SL: 150, '3A': 400, '2A': 570 }),
      stop('Chittorgarh Jn', '04:30', '04:40', 1, { SL: 260, '3A': 690, '2A': 980 }),
      stop('Udaipur City', '07:00', null, 1, { SL: 330, '3A': 870, '2A': 1230 }),
    ],
  },
  {
    trainNumber: '06502',
    name: 'Udaipur Bengaluru Humsafar Express',
    runningDays: ['Wed', 'Sat'],
    classes: [{ type: '3A', totalSeats: 48 }],
    stops: [
      stop('Udaipur City', null, '15:00', 0, { '3A': 0 }),
      stop('Ahmedabad', '21:00', '21:20', 0, { '3A': 500 }),
      stop('Vadodara Jn', '23:00', '23:10', 0, { '3A': 700 }),
      stop('Pune Jn', '11:30', '11:40', 1, { '3A': 1700 }),
      stop('Hubballi Jn', '21:00', '21:10', 1, { '3A': 2700 }),
      stop('KSR Bengaluru', '04:40', null, 2, { '3A': 3600 }),
    ],
  },
  {
    trainNumber: '06532',
    name: 'Udaipur Ahmedabad Express',
    runningDays: DAILY,
    classes: [
      { type: 'SL', totalSeats: 72 },
      { type: '3A', totalSeats: 64 },
      { type: '2A', totalSeats: 46 },
    ],
    stops: [
      stop('Udaipur City', null, '06:00', 0, { SL: 0, '3A': 0, '2A': 0 }),
      stop('Ahmedabad', '11:30', null, 0, { SL: 190, '3A': 520, '2A': 740 }),
    ],
  },
  {
    trainNumber: '06534',
    name: 'Udaipur Ahmedabad Intercity',
    runningDays: DAILY,
    classes: [
      { type: 'SL', totalSeats: 72 },
      { type: '3A', totalSeats: 64 },
    ],
    stops: [
      stop('Udaipur City', null, '17:00', 0, { SL: 0, '3A': 0 }),
      stop('Ahmedabad', '22:30', null, 0, { SL: 170, '3A': 480 }),
    ],
  },
  {
    trainNumber: '06515',
    name: 'Ahmedabad Yesvantpur Express',
    runningDays: ['Mon', 'Tue', 'Thu', 'Fri', 'Sun'],
    classes: [
      { type: 'SL', totalSeats: 72 },
      { type: '3A', totalSeats: 64 },
    ],
    stops: [
      stop('Ahmedabad', null, '14:00', 0, { SL: 0, '3A': 0 }),
      stop('Vadodara Jn', '15:50', '16:00', 0, { SL: 60, '3A': 150 }),
      stop('Pune Jn', '02:30', '02:40', 1, { SL: 230, '3A': 600 }),
      stop('Hubballi Jn', '12:00', '12:10', 1, { SL: 440, '3A': 1150 }),
      stop('Yesvantpur Jn', '19:00', null, 1, { SL: 680, '3A': 1780 }),
    ],
  },
  {
    trainNumber: '06516',
    name: 'Ahmedabad Bengaluru Superfast',
    runningDays: ['Tue', 'Wed', 'Sat'],
    classes: [
      { type: 'SL', totalSeats: 72 },
      { type: '3A', totalSeats: 64 },
      { type: '2A', totalSeats: 46 },
    ],
    stops: [
      stop('Ahmedabad', null, '13:00', 0, { SL: 0, '3A': 0, '2A': 0 }),
      stop('Vadodara Jn', '14:40', '14:45', 0, { SL: 70, '3A': 170, '2A': 240 }),
      stop('Pune Jn', '23:50', '23:59', 0, { SL: 260, '3A': 680, '2A': 970 }),
      stop('Hubballi Jn', '08:00', '08:05', 1, { SL: 490, '3A': 1290, '2A': 1830 }),
      stop('KSR Bengaluru', '14:30', null, 1, { SL: 750, '3A': 1980, '2A': 2800 }),
    ],
  },
];

// Demo accounts. Admins can only be created here: the API has no way to register one.
// Override the defaults with environment variables for any shared deployment.
const accounts = [
  {
    name: 'Patrigamini Admin',
    email: process.env.SEED_ADMIN_EMAIL || 'admin@patrigamini.com',
    password: process.env.SEED_ADMIN_PASSWORD || 'Admin@1234',
    passwordFromEnv: Boolean(process.env.SEED_ADMIN_PASSWORD),
    role: 'admin',
  },
  {
    name: 'Demo User',
    email: process.env.SEED_USER_EMAIL || 'demo@patrigamini.com',
    password: process.env.SEED_USER_PASSWORD || 'Demo@1234',
    passwordFromEnv: Boolean(process.env.SEED_USER_PASSWORD),
    role: 'user',
  },
];

// Upsert by email: re-running the seed resets these two accounts but keeps everyone else's.
const seedAccounts = async () => {
  for (const { name, email, password, role } of accounts) {
    const passwordHash = await hashPassword(password);
    await User.updateOne(
      { email: email.toLowerCase() },
      { $set: { name, passwordHash, role } },
      { upsert: true, runValidators: true }
    );
  }
};

const seed = async () => {
  await connectDB();

  // Clear bookings and seat counters too: they reference trains that are about to be replaced.
  const [bookings, inventories, oldTrains] = await Promise.all([
    Booking.deleteMany({}),
    SeatInventory.deleteMany({}),
    Train.deleteMany({}),
    Station.deleteMany({}),
    Journey.deleteMany({}), // journeys are made of bookings
  ]);
  await Station.insertMany(stations);
  const inserted = await Train.insertMany(trains);
  const simulated = await Train.insertMany(simulatedTrains);

  console.log(
    `Removed ${oldTrains.deletedCount} train(s), ${bookings.deletedCount} booking(s), ` +
      `${inventories.deletedCount} seat inventory record(s).`
  );
  await invalidateDataStandalone({ timetable: true }); // cached timetable, searches and stats refer to the old data
  console.log(`Inserted ${inserted.length} train(s):`);
  inserted.forEach((t) => console.log(`  ${t.trainNumber}  ${t.name} (${t.source} -> ${t.destination})`));
  console.log(`Inserted ${simulated.length} SIMULATED train(s) (invented timetables and fares):`);
  simulated.forEach((t) =>
    console.log(`  ${t.trainNumber}  ${t.name} (${t.stops.map((s) => s.station).join(' -> ')})`)
  );
  console.log(`Inserted ${stations.length} station(s).`);

  await seedAccounts();
  console.log('Demo accounts:');
  accounts.forEach((a) =>
    console.log(
      `  ${a.role.padEnd(5)}  ${a.email}  /  ${a.passwordFromEnv ? '(password from .env)' : a.password}`
    )
  );
};

seed()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    console.error('Seeding failed:', err.message);
    await mongoose.disconnect();
    process.exit(1);
  });
