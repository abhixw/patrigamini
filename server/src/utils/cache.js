const Redis = require('ioredis');
const { getRedis } = require('../config/redis');

const PREFIX = 'patrigamini:';
const VERSION_KEY = `${PREFIX}data-version`;

// Runs a Redis command, but never lets a cache problem break a request:
// if Redis is missing or the command fails, the fallback value is returned instead.
const safely = async (command, fallback) => {
  const redis = getRedis();
  if (!redis) return fallback;
  try {
    return await command(redis);
  } catch {
    return fallback;
  }
};

const getJSON = (key) =>
  safely(async (redis) => {
    const raw = await redis.get(PREFIX + key);
    return raw === null ? null : JSON.parse(raw);
  }, null);

const setJSON = (key, value, ttlSeconds) =>
  safely((redis) => redis.set(PREFIX + key, JSON.stringify(value), 'EX', ttlSeconds), null);

// Read-through cache: return the cached value, or compute it, store it and return it.
// status is HIT, MISS, or OFF (Redis not available).
const remember = async (key, ttlSeconds, compute) => {
  if (!getRedis()) return { value: await compute(), status: 'OFF' };

  const cached = await getJSON(key);
  if (cached !== null) return { value: cached, status: 'HIT' };

  const value = await compute();
  await setJSON(key, value, ttlSeconds);
  return { value, status: 'MISS' };
};

// Cache invalidation with a version number instead of deleting keys:
// every cached search/stats key includes the current data version. Any write (booking,
// cancellation, train change) increments the version, so all older entries simply stop
// being read and expire on their own. One atomic INCR, no key scanning.
const getDataVersion = () => safely(async (redis) => (await redis.get(VERSION_KEY)) || '0', null);

const invalidateData = () => safely((redis) => redis.incr(VERSION_KEY), null);

// Like remember(), but the key is tied to the current data version.
// The version is read BEFORE computing, so a result computed while a write happens is
// stored under the old version and never served after the write.
const rememberData = async (name, ttlSeconds, compute) => {
  const version = await getDataVersion();
  if (version === null) return { value: await compute(), status: 'OFF' };
  return remember(`${name}:v${version}`, ttlSeconds, compute);
};

// For scripts (seed, concurrency test) that change MongoDB directly, outside the server:
// opens a short-lived connection just to bump the data version.
const invalidateDataStandalone = async () => {
  if (!process.env.REDIS_URL) return;
  const redis = new Redis(process.env.REDIS_URL, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    retryStrategy: () => null, // don't keep retrying in a one-off script
  });
  try {
    await redis.connect();
    await redis.incr(VERSION_KEY);
  } catch {
    // Redis not running: nothing is cached, so there is nothing to invalidate.
  } finally {
    redis.disconnect();
  }
};

module.exports = {
  getJSON,
  setJSON,
  remember,
  rememberData,
  invalidateData,
  invalidateDataStandalone,
};
