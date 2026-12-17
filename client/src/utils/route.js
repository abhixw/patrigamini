// Times along a train's route, mirroring server/src/utils/trainRoute.js.
// A stop's dayOffset is the day of its arrival (for the first stop, its departure), counted
// from the day the train leaves its origin.

export const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY_MINUTES = 24 * 60;

const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

// Minutes after midnight of the origin day.
export const arrivalOf = (stop) => (stop.dayOffset || 0) * DAY_MINUTES + toMinutes(stop.arrivalTime);
// A departure clock time earlier than the arrival means the halt crosses midnight.
export const departureOf = (stop) => {
  const departure = (stop.dayOffset || 0) * DAY_MINUTES + toMinutes(stop.departureTime);
  return stop.arrivalTime && departure < arrivalOf(stop) ? departure + DAY_MINUTES : departure;
};

export const formatDuration = (minutes) =>
  `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;

export const changesText = (changes) =>
  changes === 0 ? 'Direct' : `${changes} change${changes > 1 ? 's' : ''}`;

// Duration of the whole trip and the day it arrives on (0 = same day, 1 = next day, ...).
// Trains from before stops existed have only two clock times: an arrival at or before the
// departure means the next day.
export const tripTimes = (train) => {
  const stops = train.stops || [];
  if (stops.length >= 2) {
    const last = stops[stops.length - 1];
    return { minutes: arrivalOf(last) - departureOf(stops[0]), arrivalDay: last.dayOffset || 0 };
  }
  let minutes = toMinutes(train.arrivalTime) - toMinutes(train.departureTime);
  const nextDay = minutes <= 0;
  if (nextDay) minutes += DAY_MINUTES;
  return { minutes, arrivalDay: nextDay ? 1 : 0 };
};

// Where and when a booked passenger travels. Bookings made before part-route booking existed
// have no stations of their own: they cover the train's whole route from its journey date.
export const bookedStretch = (booking) => ({
  from: booking.fromStation || booking.train?.source,
  to: booking.toStation || booking.train?.destination,
  boardingDate: booking.boardingDate || booking.journeyDate,
});
