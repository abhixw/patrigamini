require('dotenv').config();
const app = require('./app');
const connectDB = require('./config/db');
const { connectRedis } = require('./config/redis');
const { getSecret } = require('./utils/auth');
const { pendingRouteMigration } = require('./migrations/routeStops');

const PORT = process.env.PORT || 5050;

const start = async () => {
  getSecret(); // fail at startup, not at the first login, if JWT_SECRET is missing or weak
  await connectDB();

  // Data in the old shape can't be booked correctly, so refuse to serve it.
  const pending = await pendingRouteMigration();
  if (pending.trains || pending.counters) {
    throw new Error(
      `${pending.trains} train(s) and ${pending.counters} seat counter(s) are in the old format. ` +
        'Run "npm run migrate" (or "npm run seed" for fresh sample data), then start the server again.'
    );
  }

  connectRedis(); // optional: the API works without it

  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
};

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

