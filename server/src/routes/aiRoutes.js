const express = require('express');
const validate = require('../middleware/validate');
const rateLimit = require('../middleware/rateLimit');
const controller = require('../controllers/aiController');
const { aiSearchRules } = require('../validators/aiValidator');

const router = express.Router();

router.post(
  '/search',
  rateLimit({ name: 'ai-search', limit: 10, windowSeconds: 60 }),
  aiSearchRules,
  validate,
  controller.aiSearch
);

module.exports = router;
