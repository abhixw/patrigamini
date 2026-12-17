// How many days ahead a journey can be searched or booked.
const BOOKING_WINDOW_DAYS = 120;
const MAX_PASSENGERS = 6;

// How long cached results live in Redis (seconds). Writes invalidate them immediately;
// the TTL only bounds staleness from changes made outside the API (e.g. editing in Compass).
const CACHE_TTL = {
  SEARCH: 60,
  STATS: 30,
  STATIONS: 300,
  AI_SEARCH: 6 * 60 * 60,
};

module.exports = { BOOKING_WINDOW_DAYS, MAX_PASSENGERS, CACHE_TTL };
