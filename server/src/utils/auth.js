const jwt = require('jsonwebtoken');

// Two portals with separate cookies, so a user session and an admin session never
// overwrite each other, and an admin session expires much sooner.
const PORTALS = {
  user: { cookie: 'patrigamini_user', role: 'user', maxAgeMs: 7 * 24 * 60 * 60 * 1000 },
  admin: { cookie: 'patrigamini_admin', role: 'admin', maxAgeMs: 8 * 60 * 60 * 1000 },
};

const getSecret = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET must be set to a random string of at least 32 characters');
  }
  // The value from .env.example is public, so it must never sign real sessions.
  if (process.env.NODE_ENV === 'production' && secret.startsWith('change-me')) {
    throw new Error('JWT_SECRET is still the example value. Generate one: openssl rand -hex 48');
  }
  return secret;
};

const signToken = (user, portal) =>
  jwt.sign({ sub: user._id.toString(), role: user.role }, getSecret(), {
    algorithm: 'HS256',
    expiresIn: Math.floor(PORTALS[portal].maxAgeMs / 1000),
  });

// Throws if the signature is wrong or the token has expired.
// The algorithm is pinned so a token can't choose a weaker one.
const verifyToken = (token) => jwt.verify(token, getSecret(), { algorithms: ['HS256'] });

// httpOnly: page JavaScript can't read the cookie, so an XSS bug can't steal the token.
// sameSite lax: the browser doesn't send it on cross-site POSTs (CSRF protection).
// secure: HTTPS only in production. path /api: only sent to the API.
const baseCookieOptions = () => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/api',
});

const setAuthCookie = (res, user, portal) => {
  res.cookie(PORTALS[portal].cookie, signToken(user, portal), {
    ...baseCookieOptions(),
    maxAge: PORTALS[portal].maxAgeMs,
  });
};

// Same options as when it was set (minus maxAge), otherwise the browser keeps the cookie.
const clearAuthCookie = (res, portal) => {
  res.clearCookie(PORTALS[portal].cookie, baseCookieOptions());
};

// Who is asking: a user only reaches their own bookings and journeys, an admin reaches all.
const requesterOf = (req) => ({ userId: req.user._id, isAdmin: req.portal === 'admin' });

module.exports = { PORTALS, requesterOf, getSecret, signToken, verifyToken, setAuthCookie, clearAuthCookie };
