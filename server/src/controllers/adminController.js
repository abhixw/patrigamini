const asyncHandler = require('../utils/asyncHandler');
const adminService = require('../services/adminService');

const getStats = asyncHandler(async (req, res) => {
  const stats = await adminService.getStats();
  res.json({ success: true, data: stats });
});

module.exports = { getStats };
