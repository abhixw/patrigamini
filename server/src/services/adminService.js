const Train = require('../models/Train');
const Booking = require('../models/Booking');
const { rememberData } = require('../utils/cache');
const { CACHE_TTL } = require('../config/constants');

const computeStats = async () => {
  // The four queries don't depend on each other, so they run in parallel.
  const [totalTrains, activeTrains, statusGroups, topTrains] = await Promise.all([
    Train.countDocuments(),
    Train.countDocuments({ isActive: true }),

    // One group per status: how many bookings, passengers and how much fare.
    Booking.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          passengers: { $sum: { $size: '$passengers' } },
          revenue: { $sum: '$totalFare' },
        },
      },
    ]),

    Booking.aggregate([
      // 1. Only confirmed bookings count towards popularity and revenue.
      { $match: { status: 'CONFIRMED' } },
      // 2. One group per train.
      {
        $group: {
          _id: '$train',
          bookings: { $sum: 1 },
          passengers: { $sum: { $size: '$passengers' } },
          revenue: { $sum: '$totalFare' },
        },
      },
      // 3. Most bookings first (revenue breaks ties), keep the top 5.
      { $sort: { bookings: -1, revenue: -1 } },
      { $limit: 5 },
      // 4. Join the train document to get its number and name (like a SQL join).
      {
        $lookup: {
          from: Train.collection.name,
          localField: '_id',
          foreignField: '_id',
          as: 'train',
        },
      },
      // 5. $lookup returns an array; turn it into a single object (keep it if the train was deleted).
      { $unwind: { path: '$train', preserveNullAndEmptyArrays: true } },
      // 6. Shape the output.
      {
        $project: {
          _id: 0,
          trainId: '$_id',
          trainNumber: '$train.trainNumber',
          name: '$train.name',
          bookings: 1,
          passengers: 1,
          revenue: 1,
        },
      },
    ]),
  ]);

  const confirmed = statusGroups.find((g) => g._id === 'CONFIRMED') || {};
  const cancelled = statusGroups.find((g) => g._id === 'CANCELLED') || {};

  return {
    totalTrains,
    activeTrains,
    totalBookings: (confirmed.count || 0) + (cancelled.count || 0),
    confirmedBookings: confirmed.count || 0,
    cancelledBookings: cancelled.count || 0,
    confirmedPassengers: confirmed.passengers || 0,
    totalRevenue: confirmed.revenue || 0,
    topTrains,
  };
};

// Cached in Redis; any booking, cancellation or train change invalidates it.
const getStats = async () => {
  const { value, status } = await rememberData('stats', CACHE_TTL.STATS, computeStats);
  return { stats: value, cacheStatus: status };
};

module.exports = { getStats };
