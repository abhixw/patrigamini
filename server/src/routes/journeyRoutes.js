const express = require('express');
const validate = require('../middleware/validate');
const rateLimit = require('../middleware/rateLimit');
const controller = require('../controllers/journeyController');
const { requireUser, requireUserOrAdmin } = require('../middleware/auth');
const {
  searchJourneyRules,
  quoteJourneyRules,
  bookJourneyRules,
  referenceRule,
} = require('../validators/journeyValidator');

const router = express.Router();

// Searching and quoting are public, like train search. POST because a search has many optional settings.
// The rate limit bounds the work one client can cause (each search runs the route engine).
router.post(
  '/search',
  rateLimit({ name: 'journey-search', limit: 30, windowSeconds: 60 }),
  searchJourneyRules,
  validate,
  controller.searchJourneys
);
router.post(
  '/quote',
  rateLimit({ name: 'journey-quote', limit: 60, windowSeconds: 60 }),
  quoteJourneyRules,
  validate,
  controller.quoteJourney
);

// Booking: signed-in passengers. A user reaches only their own journeys, an admin any.
router.post('/book', requireUser, bookJourneyRules, validate, controller.bookJourney);
router.get('/:reference', requireUserOrAdmin, referenceRule, validate, controller.getJourney);
router.patch('/:reference/cancel', requireUserOrAdmin, referenceRule, validate, controller.cancelJourney);

module.exports = router;
