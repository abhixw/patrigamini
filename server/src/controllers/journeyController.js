const asyncHandler = require('../utils/asyncHandler');
const journeyService = require('../services/journeyService');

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

module.exports = { searchJourneys, quoteJourney, listStations };
