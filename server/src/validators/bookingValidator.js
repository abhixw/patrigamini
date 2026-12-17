const { body, param, query } = require('express-validator');
const { journeyDateRule } = require('./commonRules');
const { toJourneyDate } = require('../utils/dateUtils');
const { MAX_PASSENGERS } = require('../config/constants');

// Optional station name: where to get on (from) or off (to). Left out: first / last stop.
const stationName = (name, label) =>
  body(name)
    .optional()
    .isString().withMessage(`${label} must be a station name`)
    .bail()
    .trim()
    .notEmpty().withMessage(`${label} must be a station name`)
    .isLength({ max: 60 }).withMessage(`${label} cannot exceed 60 characters`);

// Who travels and how to reach them: the same for one train and for a whole journey.
const travellerRules = [
  body('passengers')
    .isArray({ min: 1, max: MAX_PASSENGERS })
    .withMessage(`Passengers must be a list of 1 to ${MAX_PASSENGERS} people`),
  body('passengers.*.name')
    .exists({ values: 'null' }).withMessage('Passenger name is required')
    .bail()
    .isString().withMessage('Passenger name must be a string')
    .bail()
    .trim()
    .notEmpty().withMessage('Passenger name is required')
    .isLength({ max: 50 }).withMessage('Passenger name cannot exceed 50 characters'),
  body('passengers.*.age')
    .isInt({ min: 1, max: 120 }).withMessage('Passenger age must be a whole number from 1 to 120')
    .toInt(),
  body('passengers.*.gender')
    .isIn(['Male', 'Female', 'Other']).withMessage('Gender must be Male, Female or Other'),
  body('contactPhone')
    .isString().withMessage('Contact phone is required')
    .bail()
    .trim()
    .matches(/^\d{10}$/).withMessage('Contact phone must be exactly 10 digits'),
];

const createBookingRules = [
  body('trainId').isMongoId().withMessage('A valid trainId is required'),
  // The date the passenger boards (at `from`, or at the first stop).
  journeyDateRule(body('journeyDate')),
  stationName('from', 'Boarding station'),
  stationName('to', 'Destination station').custom((to, { req }) => {
    if (typeof req.body.from === 'string' && req.body.from.trim().toLowerCase() === to.toLowerCase()) {
      throw new Error('Boarding and destination stations must be different');
    }
    return true;
  }),
  body('classType').isIn(['SL', '3A', '2A']).withMessage('Class type must be one of SL, 3A, 2A'),
  ...travellerRules,
];

const pnrRule = [param('pnr').matches(/^\d{10}$/).withMessage('PNR must be exactly 10 digits')];

// Passenger chart: past dates are allowed here (an admin may look at an old chart).
const chartRules = [
  query('trainId').isMongoId().withMessage('A valid trainId is required'),
  query('date')
    .custom((value) => Boolean(toJourneyDate(value)))
    .withMessage('Date must be a valid date in YYYY-MM-DD format'),
];

module.exports = { createBookingRules, travellerRules, pnrRule, chartRules };
