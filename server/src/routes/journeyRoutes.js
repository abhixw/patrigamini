const express = require('express');
const validate = require('../middleware/validate');
const rateLimit = require('../middleware/rateLimit');
const controller = require('../controllers/journeyController');
const { searchJourneyRules, quoteJourneyRules } = require('../validators/journeyValidator');

const router = express.Router();

// Public, like train search. POST because a search has many optional settings.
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

module.exports = router;
