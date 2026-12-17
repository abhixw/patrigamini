const { body, param, query } = require('express-validator');
const Train = require('../models/Train');
const { journeyDateRule } = require('./commonRules');

const { WEEKDAYS, CLASS_TYPES } = Train;
const { TIME_REGEX, MIN_STOPS, MAX_STOPS, MAX_DAY_OFFSET } = require('../utils/trainRoute');

// A train can be sent the simple way (source, destination, two times, a fare per class) or
// with its full list of stops. With stops, the simple fields are derived from the first and
// last stop, so they are no longer required. The structural rules (first stop has no arrival,
// times increase, fares increase...) are checked once, by the Train model.
const withoutStops = () => body('stops').not().exists();

// Builds the body rules. For create every field is required; for update (partial = true)
// each field is checked only if it was sent.
const trainBodyRules = (partial) => {
  const field = (name) => (partial ? body(name).optional() : body(name));
  // Route summary fields: required on create unless the stops are sent instead.
  const routeField = (name) => (partial ? body(name).optional() : body(name).if(withoutStops()));

  // Required string: must exist, be a string, and not be blank after trimming.
  // .bail() stops the chain at the first failure, so each field gets one clear message.
  const text = (name, label, start = field) =>
    start(name)
      .exists({ values: 'null' }).withMessage(`${label} is required`)
      .bail()
      .isString().withMessage(`${label} must be a string`)
      .bail()
      .trim()
      .notEmpty().withMessage(`${label} is required`)
      .bail();

  return [
    text('trainNumber', 'Train number')
      .matches(/^\d{5}$/).withMessage('Train number must be exactly 5 digits'),
    text('name', 'Name')
      .isLength({ max: 100 }).withMessage('Name cannot exceed 100 characters'),
    text('source', 'Source', routeField)
      .isLength({ max: 50 }).withMessage('Source cannot exceed 50 characters'),
    text('destination', 'Destination', routeField)
      .isLength({ max: 50 }).withMessage('Destination cannot exceed 50 characters')
      .custom((destination, { req }) => {
        if (
          typeof req.body.source === 'string' &&
          req.body.source.trim().toLowerCase() === destination.toLowerCase()
        ) {
          throw new Error('Source and destination must be different');
        }
        return true;
      }),
    text('departureTime', 'Departure time', routeField)
      .matches(TIME_REGEX).withMessage('Departure time must be in HH:mm (24-hour) format'),
    text('arrivalTime', 'Arrival time', routeField)
      .matches(TIME_REGEX).withMessage('Arrival time must be in HH:mm (24-hour) format'),
    field('runningDays')
      .isArray({ min: 1 }).withMessage('At least one running day is required')
      .bail()
      .custom((days) => days.every((day) => WEEKDAYS.includes(day)))
      .withMessage(`Running days must be from ${WEEKDAYS.join(', ')}`)
      .bail()
      .custom((days) => new Set(days).size === days.length)
      .withMessage('Running days must not repeat'),
    field('classes')
      .isArray({ min: 1 }).withMessage('At least one class is required')
      .bail()
      .custom((classes) => new Set(classes.map((c) => c && c.type)).size === classes.length)
      .withMessage('Each class type can appear only once'),
    body('classes.*.type')
      .isIn(CLASS_TYPES).withMessage(`Class type must be one of ${CLASS_TYPES.join(', ')}`),
    body('classes.*.totalSeats')
      .isInt({ min: 1, max: 500 }).withMessage('Total seats must be a whole number from 1 to 500')
      .toInt(),
    // With stops, each class's fare is its fare at the last stop.
    body('classes.*.fare')
      .if(withoutStops())
      .isFloat({ min: 1 }).withMessage('Fare must be a number of at least 1')
      .toFloat(),
    body('stops')
      .optional()
      .isArray({ min: MIN_STOPS, max: MAX_STOPS })
      .withMessage(`A route needs ${MIN_STOPS} to ${MAX_STOPS} stops`),
    body('stops.*.station')
      .exists({ values: 'null' }).withMessage('Station is required')
      .bail()
      .isString().withMessage('Station must be a string')
      .bail()
      .trim()
      .notEmpty().withMessage('Station is required')
      .isLength({ max: 50 }).withMessage('Station cannot exceed 50 characters'),
    body(['stops.*.arrivalTime', 'stops.*.departureTime'])
      .optional({ values: 'null' })
      .matches(TIME_REGEX).withMessage('Times must be in HH:mm (24-hour) format'),
    body('stops.*.dayOffset')
      .optional()
      .isInt({ min: 0, max: MAX_DAY_OFFSET }).withMessage(`Day offset must be a whole number from 0 to ${MAX_DAY_OFFSET}`)
      .toInt(),
    body('stops.*.fares')
      .optional()
      .isObject().withMessage('Fares must be an object of class: fare'),
    body('stops.*.fares.*')
      .isFloat({ min: 0 }).withMessage('Fares must be numbers of at least 0')
      .toFloat(),
    body('isActive')
      .optional()
      .isBoolean({ strict: true }).withMessage('isActive must be true or false'),
  ];
};

const trainIdRule = [param('id').isMongoId().withMessage('Invalid train ID')];

const createTrainRules = trainBodyRules(false);

const updateTrainRules = [...trainIdRule, ...trainBodyRules(true)];

const listTrainRules = [
  query('source').optional().isString().trim().isLength({ max: 50 }),
  query('destination').optional().isString().trim().isLength({ max: 50 }),
];

const availabilityRules = [...trainIdRule, journeyDateRule(query('date'))];

const searchTrainRules = [
  query('from')
    .exists({ values: 'falsy' }).withMessage('From station is required')
    .bail()
    .isString().trim().isLength({ max: 50 }).withMessage('From station is too long'),
  query('to')
    .exists({ values: 'falsy' }).withMessage('To station is required')
    .bail()
    .isString().trim().isLength({ max: 50 }).withMessage('To station is too long'),
  journeyDateRule(query('date')),
];

module.exports = {
  trainIdRule,
  createTrainRules,
  updateTrainRules,
  listTrainRules,
  searchTrainRules,
  availabilityRules,
};
