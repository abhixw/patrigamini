// One train, between two of its stops, boarded on a given date: the rules shared by
// partial-route bookings and journey quotes.
//
// Dates. A passenger gives the date they BOARD. Seat counters, running days and the stored
// journeyDate all refer to the date the train leaves its FIRST stop (the run date). For a
// stop the train leaves k days after its first departure, run date = boarding date - k.
// Boarding at the first stop (k = 0) is the old whole-route booking: both dates are the same.

const ApiError = require('../utils/ApiError');
const { addDays, formatJourneyDate, getWeekday } = require('../utils/dateUtils');
const { routeStops, stopIndex, stopTimes, segmentFare, legCount, DAY_MINUTES } = require('../utils/trainRoute');

const DAY_MS = 24 * 60 * 60 * 1000;

const clock = (runDate, minutes) => {
  const day = Math.floor(minutes / DAY_MINUTES);
  const inDay = minutes - day * DAY_MINUTES;
  return {
    date: formatJourneyDate(addDays(runDate, day)),
    time: `${String(Math.floor(inDay / 60)).padStart(2, '0')}:${String(inDay % 60).padStart(2, '0')}`,
  };
};

// train: a Train document or plain object. boardingDate: Date (midnight UTC).
// from / to: station names (case-insensitive); left out, the first / last stop.
const resolveSegment = (train, { boardingDate, from, to, classType }) => {
  const stops = routeStops(train);
  const fromStop = from ? stopIndex(stops, from) : 0;
  const toStop = to ? stopIndex(stops, to) : stops.length - 1;
  if (fromStop < 0) throw new ApiError(400, `Train ${train.trainNumber} does not stop at ${from}`);
  if (toStop < 0) throw new ApiError(400, `Train ${train.trainNumber} does not stop at ${to}`);
  if (fromStop >= toStop) {
    throw new ApiError(400, `On train ${train.trainNumber}, ${stops[fromStop].station} must come before ${stops[toStop].station}`);
  }

  const trainClass = train.classes.find((cls) => cls.type === classType);
  if (!trainClass) throw new ApiError(400, `Class ${classType} is not available on this train`);

  const departure = stopTimes(stops[fromStop]).departure;
  const { arrival } = stopTimes(stops[toStop]);
  const dayOfBoarding = Math.floor(departure / DAY_MINUTES);
  const runDate = addDays(boardingDate, -dayOfBoarding);
  const weekday = getWeekday(runDate);
  if (!train.runningDays.includes(weekday)) {
    // Same message as before for a whole-route booking; otherwise say which day matters.
    throw new ApiError(
      400,
      dayOfBoarding === 0
        ? `This train does not run on ${getWeekday(boardingDate)}`
        : `Train ${train.trainNumber} does not call at ${stops[fromStop].station} on ${formatJourneyDate(boardingDate)} ` +
          `(that would be its ${weekday} departure from ${stops[0].station}, and it does not run on ${weekday})`
    );
  }

  const runDay = Math.round(runDate.getTime() / DAY_MS);
  return {
    train,
    classType,
    trainClass,
    runDate,
    boardingDate,
    fromStop,
    toStop,
    fromStation: stops[fromStop].station,
    toStation: stops[toStop].station,
    legs: legCount(stops),
    departureAt: clock(runDate, departure),
    arrivalAt: clock(runDate, arrival),
    // Minutes since 1970-01-01 00:00 (IST clock time), to compare segments of different runs.
    absoluteDeparture: runDay * DAY_MINUTES + departure,
    absoluteArrival: runDay * DAY_MINUTES + arrival,
    durationMinutes: arrival - departure,
    fare: segmentFare(stops, classType, fromStop, toStop),
  };
};

module.exports = { resolveSegment };
