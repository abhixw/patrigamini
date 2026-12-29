const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const { PORTALS } = require('../utils/auth');

const SALT_ROUNDS = 10;

// Compared against when the email doesn't exist, so a login takes about the same time
// whether or not the account exists (otherwise response time would reveal valid emails).
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', SALT_ROUNDS);

const hashPassword = (password) => bcrypt.hash(password, SALT_ROUNDS);

// Creates an account with the given role. The role never comes from the request body:
// the passenger sign-up always passes 'user', the admin sign-up 'admin'.
const createAccount = async ({ name, email, password }, role) => {
  const passwordHash = await hashPassword(password);
  try {
    return await User.create({ name, email, passwordHash, role });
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

// Passenger sign-up: always a normal user, whatever the request body says.
const register = (account) => createAccount(account, 'user');

// Admin sign-up is off unless the server has ADMIN_INVITE_CODE set to a long value.
// A short code could be guessed, so it counts as not set.
const MIN_INVITE_CODE_LENGTH = 16;
const adminSignupEnabled = () => (process.env.ADMIN_INVITE_CODE || '').length >= MIN_INVITE_CODE_LENGTH;

// Compares hashes of equal length, so the time taken doesn't reveal how much of the code matched.
const sameSecret = (a, b) => {
  const hash = (value) => crypto.createHash('sha256').update(value).digest();
  return crypto.timingSafeEqual(hash(a), hash(b));
};

// Admin sign-up: needs the invite code. The code is checked before anything else, so
// without it the response doesn't even reveal whether an email is already registered.
const registerAdmin = ({ inviteCode, ...account }) => {
  if (!adminSignupEnabled()) {
    throw new ApiError(403, 'Admin sign-up is turned off on this server. Ask an existing admin for access.');
  }
  if (!sameSecret(inviteCode, process.env.ADMIN_INVITE_CODE)) {
    throw new ApiError(403, 'The admin invite code is not valid', [
      { path: 'inviteCode', message: 'This invite code is not valid' },
    ]);
  }
  return createAccount(account, 'admin');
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

module.exports = { createAccount, register, registerAdmin, adminSignupEnabled, login, hashPassword };
