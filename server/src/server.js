require('dotenv').config();
const app = require('./app');
const connectDB = require('./config/db');
const { connectRedis } = require('./config/redis');
const { getSecret } = require('./utils/auth');

const PORT = process.env.PORT || 5050;

const start = async () => {
  getSecret(); // fail at startup, not at the first login, if JWT_SECRET is missing or weak
  await connectDB();
  connectRedis(); // optional: the API works without it

  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
};

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

