const express = require('express');
const validate = require('../middleware/validate');
const controller = require('../controllers/bookingController');
const { createBookingRules, pnrRule, chartRules } = require('../validators/bookingValidator');

const router = express.Router();

router
  .route('/')
  .get(chartRules, validate, controller.getPassengerChart)
  .post(createBookingRules, validate, controller.createBooking);

router.get('/pnr/:pnr', pnrRule, validate, controller.getBookingByPnr);
router.patch('/pnr/:pnr/cancel', pnrRule, validate, controller.cancelBooking);

module.exports = router;
