const { toJourneyDate, isPastDate, isBeyondDays } = require('../utils/dateUtils');
const { BOOKING_WINDOW_DAYS } = require('../config/constants');

// Shared rule for a journey date given as "YYYY-MM-DD", in the query string or the body.
// It must be a real date, not in the past, and within the booking window.
const journeyDateRule = (chain) =>
  chain
    .exists({ values: 'falsy' }).withMessage('Date is required')
    .bail()
    .custom((value) => {
      const date = toJourneyDate(value);
      if (!date) throw new Error('Date must be a valid date in YYYY-MM-DD format');
      if (isPastDate(date)) throw new Error('Date cannot be in the past');
      if (isBeyondDays(date, BOOKING_WINDOW_DAYS)) {
        throw new Error(`Date cannot be more than ${BOOKING_WINDOW_DAYS} days ahead`);
      }
      return true;
    });

module.exports = { journeyDateRule };
