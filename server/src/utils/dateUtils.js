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

// Today's calendar date at 00:00 UTC.
// NOTE: "today" is the UTC date. Between 00:00 and 05:30 IST this is still yesterday in UTC.
const todayUtc = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
};

const isPastDate = (date) => new Date(date).getTime() < todayUtc().getTime();

const isBeyondDays = (date, days) => new Date(date).getTime() > todayUtc().getTime() + days * DAY_MS;

const addDays = (date, days) => new Date(new Date(date).getTime() + days * DAY_MS);

module.exports = {
  toJourneyDate,
  formatJourneyDate,
  getWeekday,
  todayUtc,
  isPastDate,
  isBeyondDays,
  addDays,
};
