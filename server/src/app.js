const express = require('express');
const cors = require('cors');
const morgan = require('morgan');

const trainRoutes = require('./routes/trainRoutes');
const bookingRoutes = require('./routes/bookingRoutes');
const adminRoutes = require('./routes/adminRoutes');
const aiRoutes = require('./routes/aiRoutes');
const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');
const { getRedis } = require('./config/redis');

const app = express();

app.use(express.json());
app.use(cors());
// Request logging, turned off during tests to keep the test output readable.
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

// Health route
app.get('/api/health', (req, res) => {
  res.json({ success: true, data: { status: 'ok', cache: getRedis() ? 'redis' : 'disabled' } });
});

app.use('/api/trains', trainRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/ai', aiRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
