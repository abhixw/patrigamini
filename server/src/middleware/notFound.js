const notFound = (req, res, next) => {
  res.status(404).json({
    success: false,
    error: { message: `Route not found: ${req.method} ${req.originalUrl}`, details: null },
  });
};

module.exports = notFound;
