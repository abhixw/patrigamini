const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { PORTALS, verifyToken } = require('../utils/auth');

// Reads one portal's cookie. Returns { user } when signed in, { forbidden: true } when the
// token is valid but for the wrong role, or {} when there is no usable session.
// The user is loaded from the database on every request, so deleting an account or
// changing its role takes effect immediately, not when the token expires.
const readSession = async (req, portal) => {
  const token = req.cookies?.[PORTALS[portal].cookie];
  if (!token) return {};

  let payload;
  try {
    payload = verifyToken(token);
  } catch {
    return {}; // expired or tampered token: treat as signed out
  }

  const user = await User.findById(payload.sub);
  if (!user) return {};
  if (user.role !== PORTALS[portal].role) return { forbidden: true };
  return { user };
};

// Middleware factory: allows the request if any of the given portals has a valid session.
// 401 = not logged in, 403 = logged in but not allowed.
const authenticate = (...portals) =>
  asyncHandler(async (req, res, next) => {
    let forbidden = false;
    for (const portal of portals) {
      const session = await readSession(req, portal);
      if (session.user) {
        req.user = session.user;
        req.portal = portal;
        return next();
      }
      forbidden = forbidden || Boolean(session.forbidden);
    }
    // Signed in, but to a portal that isn't allowed here (e.g. a user on an admin route): 403.
    if (!forbidden) {
      for (const portal of Object.keys(PORTALS).filter((p) => !portals.includes(p))) {
        if ((await readSession(req, portal)).user) forbidden = true;
      }
    }
    if (forbidden) throw new ApiError(403, 'You do not have permission to do this');
    throw new ApiError(401, 'Please log in to continue');
  });

const requireUser = authenticate('user');
const requireAdmin = authenticate('admin');
const requireUserOrAdmin = authenticate('user', 'admin');

module.exports = { readSession, requireUser, requireAdmin, requireUserOrAdmin };
