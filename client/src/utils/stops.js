// Editing a train's stops in the admin form. The rules mirror validateStops in
// server/src/utils/trainRoute.js (which has the last word), so mistakes show before saving.
import { arrivalOf, departureOf, TIME_REGEX } from './route';

export const MAX_STOPS = 50;
export const MAX_DAY_OFFSET = 6;

let nextKey = 0;
const newKey = () => `stop-${(nextKey += 1)}`; // React keys: rows are inserted and removed

const blankStop = (dayOffset = 0) => ({
  key: newKey(),
  station: '',
  arrivalTime: '',
  departureTime: '',
  dayOffset,
  fares: {},
});

// A saved stop -> editable text values.
export const toEditableStop = (stop) => ({
  ...blankStop(stop.dayOffset || 0),
  station: stop.station,
  arrivalTime: stop.arrivalTime || '',
  departureTime: stop.departureTime || '',
  fares: Object.fromEntries(Object.entries(stop.fares || {}).map(([type, fare]) => [type, String(fare)])),
});

// The simple form (from, to, two times, a fare per class) as a list of stops, with an empty
// one in the middle to fill in. savedLastDay keeps an arrival day set on the train itself.
export const stopsFromSimple = ({ source, destination, departureTime, arrivalTime, classes }, savedLastDay) => {
  const lastDay = savedLastDay ?? (arrivalTime && departureTime && arrivalTime <= departureTime ? 1 : 0);
  return [
    { ...blankStop(), station: source, departureTime },
    blankStop(),
    {
      ...blankStop(lastDay),
      station: destination,
      arrivalTime,
      fares: Object.fromEntries(classes.map((c) => [c.type, String(c.fare)])),
    },
  ];
};

// A new stop after stop `index`, on the same day as that stop.
export const insertStopAfter = (stops, index) => [
  ...stops.slice(0, index + 1),
  blankStop(stops[index].dayOffset),
  ...stops.slice(index + 1),
];

// What the API expects: no arrival at the first stop, no departure at the last, fares as numbers.
export const toApiStops = (stops, classTypes) =>
  stops.map((stop, i) => ({
    station: stop.station.trim(),
    ...(i > 0 && { arrivalTime: stop.arrivalTime }),
    ...(i < stops.length - 1 && { departureTime: stop.departureTime }),
    dayOffset: i === 0 ? 0 : Number(stop.dayOffset),
    fares: Object.fromEntries(classTypes.map((type) => [type, i === 0 ? 0 : Number(stop.fares[type])])),
  }));

// Returns { 'stops.1.arrivalTime': message, ... }, the same keys the API uses in its errors.
export const validateStops = (stops, classTypes) => {
  const errors = {};
  const last = stops.length - 1;
  const seen = new Set();
  let previousDeparture = null;

  stops.forEach((stop, i) => {
    const at = `stops.${i}`;
    const name = stop.station.trim().toLowerCase();
    if (!name) errors[`${at}.station`] = 'Station is required';
    else if (seen.has(name)) errors[`${at}.station`] = 'Already on this route';
    seen.add(name);

    const hasArrival = i > 0 && TIME_REGEX.test(stop.arrivalTime);
    const hasDeparture = i < last && TIME_REGEX.test(stop.departureTime);
    if (i > 0 && !hasArrival) errors[`${at}.arrivalTime`] = 'Enter a time (HH:mm)';
    if (i < last && !hasDeparture) errors[`${at}.departureTime`] = 'Enter a time (HH:mm)';

    if (hasArrival && previousDeparture !== null && arrivalOf(stop) <= previousDeparture) {
      errors[`${at}.arrivalTime`] = 'Must be after leaving the previous stop (check the day too)';
    }
    previousDeparture = hasDeparture ? departureOf(stop) : null;

    classTypes.forEach((type) => {
      if (i === 0) return; // always 0: fares are counted from here
      const text = stop.fares[type] ?? '';
      const fare = Number(text);
      const before = i === 1 ? 0 : Number(stops[i - 1].fares[type] || NaN);
      if (text === '' || Number.isNaN(fare)) errors[`${at}.fares.${type}`] = 'Enter a fare';
      else if (fare <= 0) errors[`${at}.fares.${type}`] = 'Must be more than 0';
      else if (fare <= before) errors[`${at}.fares.${type}`] = `Must be more than ₹${before}`;
      else if (i === last && fare < 1) errors[`${at}.fares.${type}`] = 'At least 1';
    });
  });
  return errors;
};
