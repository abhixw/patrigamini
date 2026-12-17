const { body, param, query } = require('express-validator');
const { journeyDateRule } = require('./commonRules');
const { toJourneyDate } = require('../utils/dateUtils');
const { MAX_PASSENGERS } = require('../config/constants');

const createBookingRules = [
  body('trainId').isMongoId().withMessage('A valid trainId is required'),
  journeyDateRule(body('journeyDate')),
  body('classType').isIn(['SL', '3A', '2A']).withMessage('Class type must be one of SL, 3A, 2A'),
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

const pnrRule = [param('pnr').matches(/^\d{10}$/).withMessage('PNR must be exactly 10 digits')];

// Passenger chart: past dates are allowed here (an admin may look at an old chart).
const chartRules = [
  query('trainId').isMongoId().withMessage('A valid trainId is required'),
  query('date')
    .custom((value) => Boolean(toJourneyDate(value)))
    .withMessage('Date must be a valid date in YYYY-MM-DD format'),
];

module.exports = { createBookingRules, pnrRule, chartRules };
