// Journey dates are stored as midnight UTC (e.g. 2026-12-25T00:00:00.000Z).
// A date like "2026-12-25" has no time, so storing it at a fixed time in a fixed zone means
// the same calendar day always maps to the same Date, whatever the server's time zone is.
// That makes equality checks (inventory lookups, passenger chart) and weekdays reliable.

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

// "YYYY-MM-DD" -> Date at 00:00 UTC. Returns null for a malformed or impossible date
// (e.g. 2026-02-30), because new Date() would silently roll it over to March.
const toJourneyDate = (value) => {
  if (typeof value !== 'string' || !DATE_REGEX.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  return date;
};

// Date -> "YYYY-MM-DD" (in UTC)
const formatJourneyDate = (date) => new Date(date).toISOString().slice(0, 10);

const getWeekday = (date) => WEEKDAYS[new Date(date).getUTCDay()];

// The railway runs on Indian time, so "today" is the current calendar date in India,
// whatever time zone the server itself is in. It is returned in the same midnight-UTC form
// as journey dates so the two can be compared directly.
const BUSINESS_TIME_ZONE = 'Asia/Kolkata';
const todayFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: BUSINESS_TIME_ZONE }); // en-CA = YYYY-MM-DD

const today = () => toJourneyDate(todayFormatter.format(new Date()));

const isPastDate = (date) => new Date(date).getTime() < today().getTime();

const isBeyondDays = (date, days) => new Date(date).getTime() > today().getTime() + days * DAY_MS;

const addDays = (date, days) => new Date(new Date(date).getTime() + days * DAY_MS);

module.exports = {
  toJourneyDate,
  formatJourneyDate,
  getWeekday,
  today,
  isPastDate,
  isBeyondDays,
  addDays,
};
