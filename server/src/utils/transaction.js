const mongoose = require('mongoose');
const ApiError = require('./ApiError');

// The browser gives up after 10 s (client/src/api/client.js). Stop retrying before that, so a
// passenger is not told "timed out" about work that then succeeds.
const DEADLINE_MS = 8000;

// Transactions need a replica set (or a sharded cluster). A standalone MongoDB has none.
const supportsTransactions = async () => {
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  return Boolean(hello.setName) || hello.msg === 'isdbgrid';
};

// Runs work(session) in one transaction: every write is kept, or none is. If two transactions
// touch the same document, MongoDB aborts one and withTransaction runs `work` again from the
// start, so `work` must do all its reading through the session and nothing outside the database.
const inTransaction = async (work) => {
  const startedAt = Date.now();
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(
      () => {
        if (Date.now() - startedAt > DEADLINE_MS) {
          throw new ApiError(503, 'Too many people are booking right now. Nothing was changed; please try again.');
        }
        return work(session);
      },
      { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } }
    );
  } finally {
    await session.endSession();
  }
};

module.exports = { supportsTransactions, inTransaction };
