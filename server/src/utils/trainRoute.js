// A train's route is its ordered list of stops. These pure functions (no database) work out
// times, fares and seats between stops. The Train model, the booking service and the journey
// engine all use them, so the rules live in one place.
//
// A stop looks like:
//   { station, arrivalTime, departureTime, dayOffset, fares: { SL, 3A, 2A } }
// - arrivalTime / departureTime are clock times (HH:mm). The first stop has no arrival and the
//   last stop has no departure.
// - dayOffset is the day of the stop's ARRIVAL (for the first stop, its departure), counted
//   from the day the train leaves its origin: 0 = same day, 1 = next day, ...
//   A departure clock time earlier than the arrival means the halt crosses midnight.
// - fares are CUMULATIVE from the origin, per class: the fare from stop i to stop j is
//   fares[j] - fares[i]. They are configured values, not a share of the distance.

const DAY_MINUTES = 24 * 60;
const MIN_STOPS = 2;
const MAX_STOPS = 50;
const MAX_DAY_OFFSET = 6;
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

const isTime = (value) => typeof value === 'string' && TIME_REGEX.test(value);

// Arrival and departure of one stop, in minutes after midnight of the day the train leaves
// its origin. null where the stop has none (origin arrival, terminus departure).
const stopTimes = (stop) => {
  const day = (stop.dayOffset || 0) * DAY_MINUTES;
  const arrival = isTime(stop.arrivalTime) ? day + toMinutes(stop.arrivalTime) : null;
  let departure = null;
  if (isTime(stop.departureTime)) {
    departure = day + toMinutes(stop.departureTime);
    if (arrival !== null && departure < arrival) departure += DAY_MINUTES; // halt crosses midnight
  }
  return { arrival, departure };
};

const fareMap = (classes, fareOf) =>
  Object.fromEntries(classes.map((cls) => [cls.type, fareOf(cls)]));

// A train defined the simple way (source, destination, two clock times, one fare per class)
// as a two-stop route. Returns null if those fields are missing or malformed: the model's
// own validators report that.
// An arrival at or before the departure clock time means the next day (the rule the app has
// always used for simple trains).
const synthesizeStops = ({ source, destination, departureTime, arrivalTime, classes = [] }) => {
  if (!source || !destination || !isTime(departureTime) || !isTime(arrivalTime)) return null;
  const arrivesNextDay = toMinutes(arrivalTime) <= toMinutes(departureTime);
  return [
    { station: source, departureTime, dayOffset: 0, fares: fareMap(classes, () => 0) },
    {
      station: destination,
      arrivalTime,
      dayOffset: arrivesNextDay ? 1 : 0,
      fares: fareMap(classes, (cls) => cls.fare),
    },
  ];
};

// The stops of any train, including a document saved before routes had stops (the migration
// adds them; this keeps reads safe in the meantime).
const routeStops = (train) =>
  train.stops && train.stops.length >= MIN_STOPS ? train.stops : synthesizeStops(train) || [];

// Checks a list of stops against the train's classes. Returns [{ path, message }], empty if valid.
// (Formats such as HH:mm and the dayOffset range are checked by the schema itself.)
const validateStops = (stops, classTypes) => {
  const errors = [];
  const add = (path, message) => errors.push({ path, message });

  if (stops.length < MIN_STOPS || stops.length > MAX_STOPS) {
    add('stops', `A route needs ${MIN_STOPS} to ${MAX_STOPS} stops`);
    return errors;
  }

  const seen = new Set();
  let previousDeparture = null;
  const last = stops.length - 1;

  stops.forEach((stop, i) => {
    const at = `stops.${i}`;
    const name = typeof stop.station === 'string' ? stop.station.trim().toLowerCase() : '';
    if (name && seen.has(name)) add(`${at}.station`, 'Each station can appear only once on a route');
    seen.add(name);

    if (i === 0) {
      if (!stop.departureTime) add(`${at}.departureTime`, 'The first stop needs a departure time');
      if (stop.arrivalTime) add(`${at}.arrivalTime`, 'The first stop has no arrival time');
      if (stop.dayOffset) add(`${at}.dayOffset`, 'The first stop is on day 0');
    } else if (i === last) {
      if (!stop.arrivalTime) add(`${at}.arrivalTime`, 'The last stop needs an arrival time');
      if (stop.departureTime) add(`${at}.departureTime`, 'The last stop has no departure time');
    } else {
      if (!stop.arrivalTime) add(`${at}.arrivalTime`, 'An intermediate stop needs an arrival time');
      if (!stop.departureTime) add(`${at}.departureTime`, 'An intermediate stop needs a departure time');
    }

    const { arrival, departure } = stopTimes(stop);
    if (i > 0 && arrival !== null && previousDeparture !== null && arrival <= previousDeparture) {
      add(`${at}.arrivalTime`, 'Each stop must be reached after the previous stop is left (check times and dayOffset)');
    }
    if (departure !== null) previousDeparture = departure;

    classTypes.forEach((type) => {
      const fare = stop.fares ? stop.fares[type] : undefined;
      if (typeof fare !== 'number' || Number.isNaN(fare)) {
        add(`${at}.fares.${type}`, `Every stop needs a fare for class ${type}`);
      } else if (i === 0 && fare !== 0) {
        add(`${at}.fares.${type}`, 'Fares are counted from the first stop, so its fare is 0');
      } else if (i > 0) {
        const previous = stops[i - 1].fares ? stops[i - 1].fares[type] : undefined;
        if (typeof previous === 'number' && fare <= previous) {
          add(`${at}.fares.${type}`, `The ${type} fare must increase at every stop`);
        }
      }
    });
  });

  return errors;
};

const legCount = (stops) => Math.max(stops.length - 1, 0);

// Index of a station on the route (case-insensitive), or -1.
const stopIndex = (stops, station) => {
  const wanted = station.trim().toLowerCase();
  return stops.findIndex((stop) => stop.station.toLowerCase() === wanted);
};

// Fare for one passenger from stop `from` to stop `to` (indices, from < to).
const segmentFare = (stops, classType, from, to) =>
  stops[to].fares[classType] - stops[from].fares[classType];

// Minutes from leaving stop `from` to reaching stop `to`.
const segmentMinutes = (stops, from, to) => stopTimes(stops[to]).arrival - stopTimes(stops[from]).departure;

// Seats free for the whole of legs from..to-1 (leg i runs from stop i to stop i+1): a seat is
// only usable if it is free on every leg of the trip.
const seatsLeft = (legs, from = 0, to = legs.length) => {
  if (!Array.isArray(legs) || from >= to) return 0;
  return Math.min(...legs.slice(from, to));
};

module.exports = {
  DAY_MINUTES,
  MIN_STOPS,
  MAX_STOPS,
  MAX_DAY_OFFSET,
  TIME_REGEX,
  toMinutes,
  stopTimes,
  synthesizeStops,
  routeStops,
  validateStops,
  legCount,
  stopIndex,
  segmentFare,
  segmentMinutes,
  seatsLeft,
};
