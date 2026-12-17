const Train = require('../models/Train');
const ApiError = require('../utils/ApiError');
const { exactMatchInsensitive } = require('../utils/regex');

// Only these fields can be set by a client. Anything else in the body (_id, createdAt, ...)
// is ignored, which prevents mass assignment.
const EDITABLE_FIELDS = [
  'trainNumber',
  'name',
  'source',
  'destination',
  'departureTime',
  'arrivalTime',
  'runningDays',
  'classes',
  'isActive',
];

const pickEditable = (data) =>
  EDITABLE_FIELDS.reduce((result, key) => {
    if (data[key] !== undefined) result[key] = data[key];
    return result;
  }, {});

const listTrains = async ({ source, destination } = {}) => {
  const filter = {};
  if (source) filter.source = exactMatchInsensitive(source);
  if (destination) filter.destination = exactMatchInsensitive(destination);
  return Train.find(filter).sort({ trainNumber: 1 });
};

const getTrainById = async (id) => {
  const train = await Train.findById(id);
  if (!train) throw new ApiError(404, 'Train not found');
  return train;
};

const createTrain = async (data) => Train.create(pickEditable(data));

// Load, change, save() instead of findByIdAndUpdate: save() runs ALL validators,
// including the source != destination hook that relies on "this" being the document.
const updateTrain = async (id, data) => {
  const train = await getTrainById(id);
  train.set(pickEditable(data));
  return train.save();
};

const deleteTrain = async (id) => {
  const train = await getTrainById(id);
  await train.deleteOne();
  return train;
};

module.exports = { listTrains, getTrainById, createTrain, updateTrain, deleteTrain };
