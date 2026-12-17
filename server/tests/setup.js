const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

// Every test file gets its own throwaway in-memory MongoDB, never the real database.
let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  // Build all indexes (e.g. unique trainNumber, unique seat inventory) before any test runs,
  // otherwise a duplicate could be inserted before the unique index exists.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
});

afterEach(async () => {
  // Start every test from empty collections so tests can't affect each other.
  const collections = Object.values(mongoose.connection.collections);
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
  jest.restoreAllMocks();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});
