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

module.exports = { createBooking };
