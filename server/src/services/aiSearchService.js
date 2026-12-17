const crypto = require('crypto');
const Groq = require('groq-sdk');
const llm = require('./llm');
const trainService = require('./trainService');
const ApiError = require('../utils/ApiError');
const { remember } = require('../utils/cache');
const { CACHE_TTL, BOOKING_WINDOW_DAYS, MAX_PASSENGERS } = require('../config/constants');
const {
  today,
  addDays,
  getWeekday,
  formatJourneyDate,
  toJourneyDate,
  isPastDate,
  isBeyondDays,
} = require('../utils/dateUtils');

const CLASS_TYPES = ['SL', '3A', '2A'];
const CALENDAR_DAYS = 14; // enough for "next Friday" or "Monday after next"
const OBJECTIVES = ['CHEAPEST', 'FASTEST', 'FEWEST_CHANGES'];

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

  // Journey preferences: optional, so an invalid one is simply dropped (never "missing").
  const inRange = (value, min, max) => (Number.isInteger(value) && value >= min && value <= max ? value : null);
  const objective = OBJECTIVES.includes(raw.objective) ? raw.objective : null;
  const maxBudget = inRange(raw.maxBudget, 1, 1000000);
  const maxChanges = inRange(raw.maxChanges, 0, 3);
  const maxWaitHours = inRange(raw.maxWaitHours, 1, 24);

  const missing = [];
  if (!from) missing.push('from');
  if (!to) missing.push('to');
  if (!date) missing.push('date');

  return {
    from,
    to,
    date,
    passengers,
    classType,
    objective,
    maxBudget,
    maxChanges,
    maxWaitHours,
    missing,
    complete: missing.length === 0,
  };
};

// Turns SDK and model errors into API errors the client can show. Most specific first.
const toApiError = (err) => {
  if (err.code === 'AI_NOT_CONFIGURED' || err instanceof Groq.AuthenticationError) {
    return new ApiError(503, 'AI search is not configured on this server. Use the search form instead.');
  }
  if (err instanceof Groq.RateLimitError) {
    return new ApiError(503, 'AI search is busy right now. Please try again in a moment.');
  }
  if (err instanceof Groq.APIConnectionError) {
    return new ApiError(503, 'AI search is unreachable right now. Use the search form instead.');
  }
  if (err instanceof Groq.APIError) {
    return new ApiError(502, 'AI search failed. Please try again or use the search form.');
  }
  if (err.code === 'AI_INCOMPLETE' || err instanceof SyntaxError) {
    return new ApiError(502, 'AI search returned an unexpected answer. Please try again.');
  }
  return err;
};

// Natural-language query -> validated search fields.
// Answers are cached in Redis. The key includes the calendar (so "tomorrow" is recomputed
// each day) and the station list (so new stations are picked up).
const interpretQuery = async (query) => {
  const normalized = query.trim().replace(/\s+/g, ' ');
  const stations = await trainService.getStationNames();
  const todayIso = formatJourneyDate(today());
  const calendar = Array.from({ length: CALENDAR_DAYS }, (_, i) => {
    const day = addDays(today(), i);
    return `${getWeekday(day)} ${formatJourneyDate(day)}`;
  });

  const key = `ai:search:${crypto
    .createHash('sha256')
    .update(JSON.stringify([normalized.toLowerCase(), calendar, stations]))
    .digest('hex')}`;

  try {
    const { value, status } = await remember(key, CACHE_TTL.AI_SEARCH, async () => {
      const raw = await llm.extractSearch({
        query: normalized,
        todayIso,
        weekday: getWeekday(today()),
        calendar,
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
