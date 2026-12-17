const express = require('express');
const validate = require('../middleware/validate');
const controller = require('../controllers/trainController');
const { requireAdmin } = require('../middleware/auth');
const {
  trainIdRule,
  createTrainRules,
  updateTrainRules,
  listTrainRules,
  searchTrainRules,
  availabilityRules,
} = require('../validators/trainValidator');

const router = express.Router();

// Reading trains is public (anyone can search). Creating, editing and deleting is admin-only.

router
  .route('/')
  .get(listTrainRules, validate, controller.listTrains)
  .post(requireAdmin, createTrainRules, validate, controller.createTrain);

// Must be registered BEFORE '/:id'. Express matches routes in order, so otherwise
// GET /search would be treated as GET /:id with id = "search" (and fail as an invalid ID).
router.get('/search', searchTrainRules, validate, controller.searchTrains);
router.get('/stations', controller.getStations);
router.get('/:id/availability', availabilityRules, validate, controller.getAvailability);

router
  .route('/:id')
  .get(trainIdRule, validate, controller.getTrain)
  .put(requireAdmin, updateTrainRules, validate, controller.updateTrain)
  .delete(requireAdmin, trainIdRule, validate, controller.deleteTrain);

module.exports = router;
