const express = require('express');
const validate = require('../middleware/validate');
const controller = require('../controllers/bookingController');
const { createBookingRules } = require('../validators/bookingValidator');

const router = express.Router();

router.post('/', createBookingRules, validate, controller.createBooking);

module.exports = router;
