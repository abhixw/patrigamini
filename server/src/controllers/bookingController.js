const asyncHandler = require('../utils/asyncHandler');
const bookingService = require('../services/bookingService');

const createBooking = asyncHandler(async (req, res) => {
  // Pass only the fields the service needs: totalFare or status from the client are ignored.
  const { trainId, journeyDate, classType, passengers, contactPhone } = req.body;
  const booking = await bookingService.createBooking({
    trainId,
    journeyDate,
    classType,
    passengers,
    contactPhone,
  });
  res.status(201).json({ success: true, data: booking });
});

const getBookingByPnr = asyncHandler(async (req, res) => {
  const booking = await bookingService.getBookingByPnr(req.params.pnr);
  res.json({ success: true, data: booking });
});

const cancelBooking = asyncHandler(async (req, res) => {
  const booking = await bookingService.cancelBooking(req.params.pnr);
  res.json({ success: true, data: booking });
});

const getPassengerChart = asyncHandler(async (req, res) => {
  const bookings = await bookingService.getPassengerChart(req.query);
  res.json({ success: true, data: bookings });
});

module.exports = { createBooking, getBookingByPnr, cancelBooking, getPassengerChart };
