const { getRedis } = require('../config/redis');

// Fixed-window rate limiter backed by Redis: at most `limit` requests per IP per window.
// Used on the AI endpoint (so one client can't run up the model bill) and on login/register
// (to slow down password guessing).
// If Redis is unavailable it lets requests through (fails open) rather than block users.
const rateLimit = ({ name, limit, windowSeconds }) => async (req, res, next) => {
  const redis = getRedis();
  if (!redis) return next();

  const window = Math.floor(Date.now() / 1000 / windowSeconds);
  const key = `patrigamini:ratelimit:${name}:${req.ip}:${window}`;

  try {
    const count = await redis.incr(key);
    if (count === 1) await redis.expire(key, windowSeconds);

    if (count > limit) {
      res.set('Retry-After', String(windowSeconds));
      return res.status(429).json({
        success: false,
        error: { message: 'Too many requests. Please wait a minute and try again.', details: null },
      });
    }
  } catch {
    // Redis hiccup: don't block the request.
  }
  return next();
};

module.exports = rateLimit;
