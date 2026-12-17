const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');

const trainRoutes = require('./routes/trainRoutes');
const bookingRoutes = require('./routes/bookingRoutes');
const adminRoutes = require('./routes/adminRoutes');
const aiRoutes = require('./routes/aiRoutes');
const { userAuthRouter, adminAuthRouter } = require('./routes/authRoutes');
const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');
const { getRedis } = require('./config/redis');

const app = express();

app.use(express.json());
app.use(cookieParser());
// In development the React app calls the API through the Vite proxy (same origin), so CORS
// only matters if the client is served from another origin. credentials: true lets the
// browser send the auth cookies to that one allowed origin.
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173', credentials: true }));
// Request logging, turned off during tests to keep the test output readable.
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

// Health route
app.get('/api/health', (req, res) => {
  res.json({ success: true, data: { status: 'ok', cache: getRedis() ? 'redis' : 'disabled' } });
});

app.use('/api/auth', userAuthRouter);
// Registered before '/api/admin' so the admin login route isn't behind the admin check.
app.use('/api/admin/auth', adminAuthRouter);
app.use('/api/trains', trainRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/ai', aiRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
