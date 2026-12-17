const asyncHandler = require('../utils/asyncHandler');
const journeyService = require('../services/journeyService');
const journeyBookingService = require('../services/journeyBookingService');
const { requesterOf } = require('../utils/auth');

// Adds sub-timings to the Server-Timing header (see app.js): timetable load, seat lookup and
// the route engine itself, so a slow search shows where its time went.
const addServerTiming = (res, timing) => {
  res.locals.serverTiming = Object.entries(timing).map(([name, dur]) => `${name};dur=${dur}`);
};

const searchJourneys = asyncHandler(async (req, res) => {
  const { result, cacheStatus, timing } = await journeyService.searchJourneys(req.body);
  res.set('X-Cache', cacheStatus);
  addServerTiming(res, timing);
  res.json({ success: true, data: result });
});

const quoteJourney = asyncHandler(async (req, res) => {
  const { classType, passengers = 1, segments } = req.body;
  const quote = await journeyService.quoteJourney({ classType, passengers, segments });
  res.set('Cache-Control', 'no-store'); // live seats and fares: never reuse
  res.json({ success: true, data: quote });
});

const listStations = asyncHandler(async (req, res) => {
  const stations = await journeyService.listStations();
  res.set('Cache-Control', 'public, max-age=300');
  res.json({ success: true, data: stations });
});

const bookJourney = asyncHandler(async (req, res) => {
  // Only these fields: fares and status are never taken from the client, the owner never from the body.
  const { classType, segments, passengers, contactPhone } = req.body;
  const journey = await journeyBookingService.bookJourney({
    userId: req.user._id,
    classType,
    segments,
    passengers,
    contactPhone,
  });
  res.status(201).json({ success: true, data: journey });
});

const getJourney = asyncHandler(async (req, res) => {
  const journey = await journeyBookingService.getJourney(req.params.reference, requesterOf(req));
  res.json({ success: true, data: journey });
});

const cancelJourney = asyncHandler(async (req, res) => {
  const journey = await journeyBookingService.cancelJourney(req.params.reference, requesterOf(req));
  res.json({ success: true, data: journey });
});

module.exports = { searchJourneys, quoteJourney, listStations, bookJourney, getJourney, cancelJourney };
