const express = require('express');
const validate = require('../middleware/validate');
const controller = require('../controllers/trainController');
const {
  trainIdRule,
  createTrainRules,
  updateTrainRules,
  listTrainRules,
} = require('../validators/trainValidator');

const router = express.Router();

router
  .route('/')
  .get(listTrainRules, validate, controller.listTrains)
  .post(createTrainRules, validate, controller.createTrain);

router
  .route('/:id')
  .get(trainIdRule, validate, controller.getTrain)
  .put(updateTrainRules, validate, controller.updateTrain)
  .delete(trainIdRule, validate, controller.deleteTrain);

module.exports = router;
