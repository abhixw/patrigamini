const asyncHandler = require('../utils/asyncHandler');
const bookingService = require('../services/bookingService');

// Who is asking: a user only reaches their own bookings, an admin reaches every booking.
const requesterOf = (req) => ({ userId: req.user._id, isAdmin: req.portal === 'admin' });

const createBooking = asyncHandler(async (req, res) => {
  // Pass only the fields the service needs: totalFare or status from the client are ignored.
  // The owner comes from the session, never from the request body.
  const { trainId, journeyDate, from, to, classType, passengers, contactPhone } = req.body;
  const booking = await bookingService.createBooking({
    userId: req.user._id,
    trainId,
    journeyDate,
    from,
    to,
    classType,
    passengers,
    contactPhone,
  });
  res.status(201).json({ success: true, data: booking });
});

const getMyBookings = asyncHandler(async (req, res) => {
  const bookings = await bookingService.getBookingsForUser(req.user._id);
  res.json({ success: true, data: bookings });
});

const getBookingByPnr = asyncHandler(async (req, res) => {
  const booking = await bookingService.getBookingByPnr(req.params.pnr, requesterOf(req));
  res.json({ success: true, data: booking });
});

const cancelBooking = asyncHandler(async (req, res) => {
  const booking = await bookingService.cancelBooking(req.params.pnr, requesterOf(req));
  res.json({ success: true, data: booking });
});

const getPassengerChart = asyncHandler(async (req, res) => {
  const bookings = await bookingService.getPassengerChart(req.query);
  res.json({ success: true, data: bookings });
});

module.exports = {
  createBooking,
  getMyBookings,
  getBookingByPnr,
  cancelBooking,
  getPassengerChart,
};
