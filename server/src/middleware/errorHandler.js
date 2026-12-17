const ApiError = require('../utils/ApiError');

const errorHandler = (err, req, res, next) => {
  let statusCode = 500;
  let message = 'Internal Server Error';
  let details = null;

  if (err.name === 'CastError') {
    statusCode = 400;
    message = 'Invalid ID';
    details = [{ path: err.path, value: err.value }];
  } else if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Malformed JSON in request body';
  } else if (err.name === 'ValidationError') {
    statusCode = 400;
    message = 'Validation failed';
    details = Object.values(err.errors).map((e) => ({
      path: e.path,
      message: e.message,
    }));
  } else if (err.code === 11000) {
    statusCode = 409;
    const field = Object.keys(err.keyValue || {}).join(', ');
    message = `A record with this ${field} already exists`;
    details = [{ path: field, message: `This ${field} is already in use` }];
  } else if (err instanceof ApiError) {
    statusCode = err.statusCode;
    message = err.message;
    details = err.details;
  }

  // Stack traces help while developing, but are hidden in production and in tests.
  if (!['production', 'test'].includes(process.env.NODE_ENV)) {
    console.error(err.stack);
  }

  res.status(statusCode).json({
    success: false,
    error: { message, details },
  });
};

module.exports = errorHandler;
