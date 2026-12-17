const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const RedisMock = require('ioredis-mock');
const { setRedisClient } = require('../src/config/redis');

// Every test file gets its own throwaway in-memory MongoDB, never the real database.
let mongoServer;
// An in-memory fake Redis, so every test runs with caching ON (never a real Redis server).
const redis = new RedisMock();

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  // Build all indexes (e.g. unique trainNumber, unique seat inventory) before any test runs,
  // otherwise a duplicate could be inserted before the unique index exists.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
});

beforeEach(() => {
  setRedisClient(redis);
});

afterEach(async () => {
  // Start every test from empty collections so tests can't affect each other.
  const collections = Object.values(mongoose.connection.collections);
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
  await redis.flushall();
  jest.restoreAllMocks();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});
