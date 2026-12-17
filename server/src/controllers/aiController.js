const asyncHandler = require('../utils/asyncHandler');
const aiSearchService = require('../services/aiSearchService');

const aiSearch = asyncHandler(async (req, res) => {
  const { interpretation, cacheStatus } = await aiSearchService.interpretQuery(req.body.query);
  res.set('X-Cache', cacheStatus);
  res.json({ success: true, data: interpretation });
});

module.exports = { aiSearch };
