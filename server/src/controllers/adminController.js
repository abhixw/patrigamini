const asyncHandler = require('../utils/asyncHandler');
const adminService = require('../services/adminService');

const getStats = asyncHandler(async (req, res) => {
  const { stats, cacheStatus } = await adminService.getStats();
  res.set('X-Cache', cacheStatus);
  res.json({ success: true, data: stats });
});

module.exports = { getStats };
