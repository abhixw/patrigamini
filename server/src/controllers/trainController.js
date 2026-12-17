const asyncHandler = require('../utils/asyncHandler');
const trainService = require('../services/trainService');

const listTrains = asyncHandler(async (req, res) => {
  const trains = await trainService.listTrains(req.query);
  res.json({ success: true, data: trains });
});

const searchTrains = asyncHandler(async (req, res) => {
  const { trains, cacheStatus } = await trainService.searchTrains(req.query);
  res.set('X-Cache', cacheStatus); // lets you see in DevTools/Postman whether Redis answered
  res.json({ success: true, data: trains });
});

// Station names for the search form's suggestions: a few hundred bytes instead of the whole
// train list. Public and rarely changing, so the browser may reuse it for 5 minutes.
const getStations = asyncHandler(async (req, res) => {
  const stations = await trainService.getStationNames();
  res.set('Cache-Control', 'public, max-age=300');
  res.json({ success: true, data: stations });
});

const getAvailability = asyncHandler(async (req, res) => {
  const { train, cacheStatus } = await trainService.getAvailability(req.params.id, req.query.date);
  res.set('X-Cache', cacheStatus);
  res.json({ success: true, data: train });
});

const getTrain = asyncHandler(async (req, res) => {
  const train = await trainService.getTrainById(req.params.id);
  res.json({ success: true, data: train });
});

const createTrain = asyncHandler(async (req, res) => {
  const train = await trainService.createTrain(req.body);
  res.status(201).json({ success: true, data: train });
});

const updateTrain = asyncHandler(async (req, res) => {
  const train = await trainService.updateTrain(req.params.id, req.body);
  res.json({ success: true, data: train });
});

const deleteTrain = asyncHandler(async (req, res) => {
  const train = await trainService.deleteTrain(req.params.id);
  res.json({ success: true, data: { id: train._id } });
});

module.exports = {
  listTrains,
  searchTrains,
  getStations,
  getAvailability,
  getTrain,
  createTrain,
  updateTrain,
  deleteTrain,
};
