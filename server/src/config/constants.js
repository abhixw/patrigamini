// How many days ahead a journey can be searched or booked.
const BOOKING_WINDOW_DAYS = 120;
const MAX_PASSENGERS = 6;

// Changing trains: the time a passenger needs at a station without its own setting, and the
// most any station may ask for.
const DEFAULT_TRANSFER_MINUTES = 30;
const MAX_TRANSFER_MINUTES = 240;

// How long cached results live in Redis (seconds). Writes invalidate them immediately;
// the TTL only bounds staleness from changes made outside the API (e.g. editing in Compass).
const CACHE_TTL = {
  SEARCH: 60,
  STATS: 30,
  STATIONS: 300,
  AI_SEARCH: 6 * 60 * 60,
};

module.exports = {
  BOOKING_WINDOW_DAYS,
  MAX_PASSENGERS,
  DEFAULT_TRANSFER_MINUTES,
  MAX_TRANSFER_MINUTES,
  CACHE_TTL,
};
