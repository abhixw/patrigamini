// Brings existing data up to the current schema (see src/migrations). Safe to re-run.
// Usage: npm run migrate
require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../src/config/db');
const { migrateRouteStops } = require('../src/migrations/routeStops');
const { invalidateDataStandalone } = require('../src/utils/cache');

const run = async () => {
  await connectDB();
  const { trains, counters } = await migrateRouteStops();
  await invalidateDataStandalone({ timetable: true }); // cached results were computed from the old shape
  console.log(`Route stops: ${trains} train(s) given stops, ${counters} seat counter(s) split into legs.`);
};

run()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    console.error('Migration failed:', err.message);
    await mongoose.disconnect();
    process.exit(1);
  });
