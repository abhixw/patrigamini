const express = require('express');
const validate = require('../middleware/validate');
const controller = require('../controllers/trainController');
const {
  trainIdRule,
  createTrainRules,
  updateTrainRules,
  listTrainRules,
  searchTrainRules,
} = require('../validators/trainValidator');

const router = express.Router();

router
  .route('/')
  .get(listTrainRules, validate, controller.listTrains)
  .post(createTrainRules, validate, controller.createTrain);

// Must be registered BEFORE '/:id'. Express matches routes in order, so otherwise
// GET /search would be treated as GET /:id with id = "search" (and fail as an invalid ID).
router.get('/search', searchTrainRules, validate, controller.searchTrains);

router
  .route('/:id')
  .get(trainIdRule, validate, controller.getTrain)
  .put(updateTrainRules, validate, controller.updateTrain)
  .delete(trainIdRule, validate, controller.deleteTrain);

module.exports = router;
