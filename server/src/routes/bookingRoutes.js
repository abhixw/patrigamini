const express = require('express');
const validate = require('../middleware/validate');
const controller = require('../controllers/bookingController');
const { requireUser, requireAdmin, requireUserOrAdmin } = require('../middleware/auth');
const { createBookingRules, pnrRule, chartRules } = require('../validators/bookingValidator');

const router = express.Router();

// Authentication runs before validation, so a signed-out request gets 401, not a list of
// field errors.
router
  .route('/')
  .get(requireAdmin, chartRules, validate, controller.getPassengerChart) // passenger chart
  .post(requireUser, createBookingRules, validate, controller.createBooking);

router.get('/mine', requireUser, controller.getMyBookings);

// A user can only see/cancel their own bookings; an admin can see/cancel any booking.
router.get('/pnr/:pnr', requireUserOrAdmin, pnrRule, validate, controller.getBookingByPnr);
router.patch('/pnr/:pnr/cancel', requireUserOrAdmin, pnrRule, validate, controller.cancelBooking);

module.exports = router;
