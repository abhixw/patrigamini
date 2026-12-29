const crypto = require('crypto');
const AdminInvite = require('../models/AdminInvite');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const { createAccount } = require('./authService');

const INVITE_HOURS = 48;

// The link carries a random token; the database keeps only its SHA-256 hash. The token has
// 256 bits of randomness, so a fast hash is enough (no bcrypt needed, unlike passwords).
const newToken = () => crypto.randomBytes(32).toString('base64url');
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

const statusOf = (invite, now = new Date()) => {
  if (invite.usedAt) return 'USED';
  if (invite.revokedAt) return 'REVOKED';
  if (invite.expiresAt <= now) return 'EXPIRED';
  return 'PENDING';
};

const pendingFilter = (now = new Date()) => ({ usedAt: null, revokedAt: null, expiresAt: { $gt: now } });

const toPublic = (invite) => ({ ...invite.toJSON(), status: statusOf(invite) });

// One message for every unusable link (unknown, used, revoked or expired), so the response
// doesn't tell anyone which links once existed.
const invalidLink = () => new ApiError(404, 'This invite link is not valid or has expired. Ask an admin for a new one.');

// An admin invites one email. The token is returned only here, once, to build the link.
// A new invite for the same email replaces any pending one, so only the newest link works.
const createInvite = async ({ email }, admin) => {
  if (await User.exists({ email })) {
    throw new ApiError(409, 'This email already has an account', [
      { path: 'email', message: 'This email already has an account. Passengers cannot be made admins here.' },
    ]);
  }
  const now = new Date();
  await AdminInvite.updateMany({ email, ...pendingFilter(now) }, { $set: { revokedAt: now } });

  const token = newToken();
  const invite = await AdminInvite.create({
    email,
    tokenHash: hashToken(token),
    invitedBy: admin._id,
    expiresAt: new Date(now.getTime() + INVITE_HOURS * 60 * 60 * 1000),
  });
  await invite.populate('invitedBy', 'name email');
  return { invite: toPublic(invite), token };
};

const listInvites = async () => {
  const invites = await AdminInvite.find()
    .sort({ createdAt: -1 })
    .limit(100)
    .populate('invitedBy', 'name email')
    .populate('usedBy', 'name email');
  return invites.map(toPublic);
};

const revokeInvite = async (id) => {
  const invite = await AdminInvite.findOneAndUpdate(
    { _id: id, ...pendingFilter() },
    { $set: { revokedAt: new Date() } },
    { new: true }
  ).populate('invitedBy', 'name email');
  if (invite) return toPublic(invite);
  if (await AdminInvite.exists({ _id: id })) {
    throw new ApiError(409, 'Only a pending invite can be revoked');
  }
  throw new ApiError(404, 'Invite not found');
};

// Used by the invite page to show which email the link is for, before the form is filled in.
const checkInvite = async (token) => {
  const invite = await AdminInvite.findOne({ tokenHash: hashToken(token), ...pendingFilter() });
  if (!invite) throw invalidLink();
  return { email: invite.email, expiresAt: invite.expiresAt };
};

// Marks the invite used in one atomic update before creating the account, so the same link
// can't create two admins, even if it is submitted twice at once. The email comes from the
// invite, never from the request. If creating the account fails, the invite is released.
const acceptInvite = async ({ token, name, password }) => {
  const now = new Date();
  const invite = await AdminInvite.findOneAndUpdate(
    { tokenHash: hashToken(token), ...pendingFilter(now) },
    { $set: { usedAt: now } },
    { new: true }
  );
  if (!invite) throw invalidLink();

  let admin;
  try {
    admin = await createAccount({ name, email: invite.email, password }, 'admin');
  } catch (err) {
    await AdminInvite.updateOne({ _id: invite._id }, { $set: { usedAt: null } });
    throw err;
  }
  await AdminInvite.updateOne({ _id: invite._id }, { $set: { usedBy: admin._id } });
  return admin;
};

module.exports = { INVITE_HOURS, createInvite, listInvites, revokeInvite, checkInvite, acceptInvite, hashToken };
