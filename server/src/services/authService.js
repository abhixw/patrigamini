const bcrypt = require('bcryptjs');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const { PORTALS } = require('../utils/auth');

const SALT_ROUNDS = 10;

// Compared against when the email doesn't exist, so a login takes about the same time
// whether or not the account exists (otherwise response time would reveal valid emails).
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', SALT_ROUNDS);

const hashPassword = (password) => bcrypt.hash(password, SALT_ROUNDS);

// Public registration always creates a normal user, whatever the request body says.
const register = async ({ name, email, password }) => {
  const passwordHash = await hashPassword(password);
  try {
    return await User.create({ name, email, passwordHash, role: 'user' });
  } catch (err) {
    // The unique index on email rejected it (also covers two sign-ups racing each other).
    if (err.code === 11000) {
      throw new ApiError(409, 'An account with this email already exists', [
        { path: 'email', message: 'An account with this email already exists. Try logging in.' },
      ]);
    }
    throw err;
  }
};

// The same message for "no such email", "wrong password" and "wrong portal", so the
// response never tells an attacker which emails exist or which accounts are admins.
const login = async ({ email, password }, portal) => {
  const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash');
  const passwordOk = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);

  if (!user || !passwordOk || user.role !== PORTALS[portal].role) {
    throw new ApiError(401, 'Invalid email or password');
  }
  return user;
};

module.exports = { register, login, hashPassword };
