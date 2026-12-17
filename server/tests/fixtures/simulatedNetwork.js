// SIMULATED railway data for the journey engine tests. Station names are real places; every
// train, time, fare and seat count is INVENTED. Times are written as they would appear in a
// timetable; fares are cumulative from the train's first stop (SL; 3A is three times that).

const MONDAY = '2030-01-07';
const TUESDAY = '2030-01-08';
const DAILY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const STATIONS = [
  { name: 'KSR Bengaluru', code: 'SBC', city: 'Bengaluru', minTransferMinutes: 30 },
  { name: 'Yesvantpur Jn', code: 'YPR', city: 'Bengaluru', minTransferMinutes: 30 },
  { name: 'Chennai Central', code: 'MAS', city: 'Chennai', minTransferMinutes: 30 },
  { name: 'Pune Jn', code: 'PUNE', city: 'Pune', minTransferMinutes: 30 },
  { name: 'Mumbai Central', code: 'MMCT', city: 'Mumbai', minTransferMinutes: 30 },
  { name: 'Bandra Terminus', code: 'BDTS', city: 'Mumbai', minTransferMinutes: 30 },
  { name: 'Vadodara Jn', code: 'BRC', city: 'Vadodara', minTransferMinutes: 20 },
  { name: 'Udaipur City', code: 'UDZ', city: 'Udaipur', minTransferMinutes: 20 },
];

// [station, arrival, departure, dayOffset, cumulative SL fare]
const train = (number, runningDays, stops, classes = { SL: 50, '3A': 30 }) => ({
  _id: `train-${number}`,
  trainNumber: number,
  name: `Simulated ${number}`,
  runningDays,
  isActive: true,
  classes: Object.entries(classes).map(([type, totalSeats]) => ({ type, totalSeats })),
  stops: stops.map(([station, arrivalTime, departureTime, dayOffset, fare]) => ({
    station,
    ...(arrivalTime && { arrivalTime }),
    ...(departureTime && { departureTime }),
    dayOffset,
    fares: { SL: fare, '3A': fare * 3 },
  })),
});

// The base network, Bengaluru -> Udaipur, chosen so each objective has a different winner:
//   direct   D1             08:00 -> 20:00 next day   36h  Rs 2000  0 changes  (fewest changes)
//   1 change A1 + B1        06:00 -> 08:00 next day   26h  Rs 1100  1 change   (fastest)
//   2 changes A1 + C1 + E1  06:00 -> 16:00 next day   34h  Rs  700  2 changes  (cheapest)
const D1 = train('06001', DAILY, [
  ['KSR Bengaluru', null, '08:00', 0, 0],
  ['Udaipur City', '20:00', null, 1, 2000],
]);
const A1 = train('06002', DAILY, [
  ['KSR Bengaluru', null, '06:00', 0, 0],
  ['Pune Jn', '18:00', null, 0, 400],
]);
const B1 = train('06003', DAILY, [
  ['Pune Jn', null, '19:00', 0, 0],
  ['Udaipur City', '08:00', null, 1, 700],
]);
const C1 = train('06004', DAILY, [
  ['Pune Jn', null, '18:45', 0, 0],
  ['Vadodara Jn', '04:00', null, 1, 150],
]);
const E1 = train('06005', DAILY, [
  ['Vadodara Jn', null, '05:00', 0, 0],
  ['Udaipur City', '16:00', null, 0, 150],
]);

const BASE = [D1, A1, B1, C1, E1];

module.exports = { MONDAY, TUESDAY, DAILY, STATIONS, train, BASE, D1, A1, B1, C1, E1 };
