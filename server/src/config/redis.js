const Redis = require('ioredis');

// Redis is OPTIONAL. Without REDIS_URL, or while Redis is down, getRedis() returns null
// and every cache call quietly falls back to MongoDB, so the app keeps working.
let client = null;
let ready = false;

const connectRedis = () => {
  if (!process.env.REDIS_URL) {
    console.log('REDIS_URL not set: caching disabled');
    return;
  }

  client = new Redis(process.env.REDIS_URL, {
    enableOfflineQueue: false, // while disconnected, fail fast instead of queueing commands
    maxRetriesPerRequest: 1,
    retryStrategy: (attempt) => Math.min(attempt * 500, 5000), // keep reconnecting in the background
  });

  client.on('ready', () => {
    ready = true;
    console.log('Redis connected: caching enabled');
  });
  client.on('close', () => {
    if (ready) console.warn('Redis connection lost: caching disabled until it reconnects');
    ready = false;
  });
  client.on('error', () => {
    // Connection errors are reported by the 'close' handler above; nothing else to do here.
  });
};

const getRedis = () => (client && ready ? client : null);

// Used by tests to plug in an in-memory Redis (or none).
const setRedisClient = (newClient) => {
  client = newClient;
  ready = Boolean(newClient);
};

const disconnectRedis = async () => {
  if (client) await client.quit().catch(() => {});
  client = null;
  ready = false;
};

module.exports = { connectRedis, getRedis, setRedisClient, disconnectRedis };
