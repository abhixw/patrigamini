const crypto = require('crypto');
const Anthropic = require('@anthropic-ai/sdk');
const llm = require('./llm');
const trainService = require('./trainService');
const ApiError = require('../utils/ApiError');
const { remember } = require('../utils/cache');
const { CACHE_TTL, BOOKING_WINDOW_DAYS, MAX_PASSENGERS } = require('../config/constants');
const {
  today,
  getWeekday,
  formatJourneyDate,
  toJourneyDate,
  isPastDate,
  isBeyondDays,
} = require('../utils/dateUtils');

const CLASS_TYPES = ['SL', '3A', '2A'];

// Model output is never trusted as-is: every field is checked against the same rules as
// the normal search form. Anything invalid becomes null and is reported as "missing".
const sanitize = (raw, stations) => {
  const findStation = (name) =>
    typeof name === 'string'
      ? stations.find((s) => s.toLowerCase() === name.trim().toLowerCase()) || null
      : null;

  const from = findStation(raw.from);
  let to = findStation(raw.to);
  if (to && from && to === from) to = null;

  const journeyDate = toJourneyDate(raw.date);
  const dateOk =
    journeyDate && !isPastDate(journeyDate) && !isBeyondDays(journeyDate, BOOKING_WINDOW_DAYS);
  const date = dateOk ? raw.date : null;

  const passengers =
    Number.isInteger(raw.passengers) && raw.passengers >= 1 && raw.passengers <= MAX_PASSENGERS
      ? raw.passengers
      : null;
  const classType = CLASS_TYPES.includes(raw.classType) ? raw.classType : null;

  const missing = [];
  if (!from) missing.push('from');
  if (!to) missing.push('to');
  if (!date) missing.push('date');

  return { from, to, date, passengers, classType, missing, complete: missing.length === 0 };
};

// Turns SDK and model errors into API errors the client can show. Most specific first.
const toApiError = (err) => {
  if (err instanceof Anthropic.CredentialsError || err instanceof Anthropic.AuthenticationError) {
    return new ApiError(503, 'AI search is not configured on this server. Use the search form instead.');
  }
  if (err instanceof Anthropic.RateLimitError) {
    return new ApiError(503, 'AI search is busy right now. Please try again in a moment.');
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return new ApiError(503, 'AI search is unreachable right now. Use the search form instead.');
  }
  if (err instanceof Anthropic.APIError) {
    return new ApiError(502, 'AI search failed. Please try again or use the search form.');
  }
  if (err.code === 'AI_REFUSED') {
    return new ApiError(422, 'Sorry, that could not be understood as a train search.');
  }
  if (err.code === 'AI_INCOMPLETE' || err instanceof SyntaxError) {
    return new ApiError(502, 'AI search returned an unexpected answer. Please try again.');
  }
  return err;
};

// Natural-language query -> validated search fields.
// Answers are cached in Redis. The key includes today's date (so "tomorrow" is recomputed
// each day) and the station list (so new stations are picked up).
const interpretQuery = async (query) => {
  const normalized = query.trim().replace(/\s+/g, ' ');
  const stations = await trainService.getStationNames();
  const todayIso = formatJourneyDate(today());

  const key = `ai:search:${crypto
    .createHash('sha256')
    .update(JSON.stringify([normalized.toLowerCase(), todayIso, stations]))
    .digest('hex')}`;

  try {
    const { value, status } = await remember(key, CACHE_TTL.AI_SEARCH, async () => {
      const raw = await llm.extractSearch({
        query: normalized,
        todayIso,
        weekday: getWeekday(today()),
        stations,
      });
      return sanitize(raw, stations);
    });
    return { interpretation: value, cacheStatus: status };
  } catch (err) {
    throw toApiError(err);
  }
};

module.exports = { interpretQuery, sanitize };
