const { body, param } = require('express-validator');
const { journeyDateRule } = require('./commonRules');
const { travellerRules } = require('./bookingValidator');
const Train = require('../models/Train');
const { MAX_PASSENGERS, MAX_TRANSFER_MINUTES } = require('../config/constants');
const { OBJECTIVES } = require('../journeys');

const { CLASS_TYPES } = Train;
const MAX_SEGMENTS = 4;

const place = (name, label) =>
  body(name)
    .exists({ values: 'null' }).withMessage(`${label} is required`)
    .bail()
    .isString().withMessage(`${label} must be a station or city name`)
    .bail()
    .trim()
    .notEmpty().withMessage(`${label} is required`)
    .isLength({ max: 60 }).withMessage(`${label} cannot exceed 60 characters`);

const optionalInt = (name, min, max, message) =>
  body(name).optional({ values: 'null' }).isInt({ min, max }).withMessage(message).bail().toInt();

const classTypeRule = (required) =>
  (required ? body('classType') : body('classType').optional())
    .isIn(CLASS_TYPES).withMessage(`Class type must be one of ${CLASS_TYPES.join(', ')}`);

const passengersRule = optionalInt('passengers', 1, MAX_PASSENGERS, `Passengers must be a whole number from 1 to ${MAX_PASSENGERS}`);

// Limits keep one search bounded: at most 3 changes, a day of waiting, three days of travel.
const searchJourneyRules = [
  place('from', 'From'),
  place('to', 'To'),
  journeyDateRule(body('date')),
  classTypeRule(false),
  passengersRule,
  body('objective')
    .optional()
    .isIn(OBJECTIVES).withMessage(`Objective must be one of ${OBJECTIVES.join(', ')}`),
  optionalInt('maxChanges', 0, 3, 'Maximum changes must be a whole number from 0 to 3'),
  optionalInt('maxWaitMinutes', 15, 24 * 60, 'Maximum wait must be from 15 to 1440 minutes'),
  optionalInt('maxDurationMinutes', 60, 72 * 60, 'Maximum journey time must be from 60 to 4320 minutes'),
  optionalInt('minTransferMinutes', 0, MAX_TRANSFER_MINUTES, `Transfer time must be from 0 to ${MAX_TRANSFER_MINUTES} minutes`),
  body('maxBudget')
    .optional({ values: 'null' })
    .isFloat({ min: 1, max: 1000000 }).withMessage('Budget must be a number from 1 to 1000000 (per passenger)')
    .bail()
    .toFloat(),
  body('onlyAvailable')
    .optional()
    .isBoolean({ strict: true }).withMessage('onlyAvailable must be true or false')
    .bail()
    .toBoolean(),
  optionalInt('k', 1, 10, 'k (journeys per list) must be from 1 to 10'),
];

const segmentRules = (min) => [
  body('segments')
    .isArray({ min, max: MAX_SEGMENTS }).withMessage(`Segments must be a list of ${min} to ${MAX_SEGMENTS} trains`),
  body('segments.*.trainId').isMongoId().withMessage('Each segment needs a valid trainId'),
  journeyDateRule(body('segments.*.date')),
  place('segments.*.from', 'Segment boarding station'),
  place('segments.*.to', 'Segment destination station'),
];

const quoteJourneyRules = [classTypeRule(true), passengersRule, ...segmentRules(1)];

// A single train is booked with POST /api/bookings.
const bookJourneyRules = [classTypeRule(true), ...segmentRules(2), ...travellerRules];

const referenceRule = [
  param('reference').matches(/^J\d{9}$/).withMessage('Journey reference must be J followed by 9 digits'),
];

module.exports = { searchJourneyRules, quoteJourneyRules, bookJourneyRules, referenceRule };
