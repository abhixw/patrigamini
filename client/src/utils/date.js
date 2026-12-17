// Booking dates follow Indian time, like the server, whatever the user's computer is set to.
const TIME_ZONE = 'Asia/Kolkata';
const isoFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }); // YYYY-MM-DD

export const BOOKING_WINDOW_DAYS = 120;

export const todayIso = () => isoFormatter.format(new Date());

// Adds days to a YYYY-MM-DD string (done in UTC so no daylight-saving shifts).
export const addDaysIso = (iso, days) => {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

export const maxBookingDateIso = () => addDaysIso(todayIso(), BOOKING_WINDOW_DAYS);

// Journey dates come from the API as midnight UTC, so they are formatted in UTC
// to always show the intended calendar day.
export const formatJourneyDate = (value) =>
  new Date(value).toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

// Real moments in time (createdAt, cancelledAt) are shown in Indian time.
export const formatDateTime = (value) =>
  new Date(value).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: TIME_ZONE,
  });

export const isoFromApiDate = (value) => new Date(value).toISOString().slice(0, 10);

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const weekdayOf = (iso) =>
  ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(`${iso}T00:00:00Z`).getUTCDay()];
