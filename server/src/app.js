const path = require('path');
const fs = require('fs');
const express = require('express');
const compression = require('compression');
const cors = require('cors');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');

const trainRoutes = require('./routes/trainRoutes');
const bookingRoutes = require('./routes/bookingRoutes');
const adminRoutes = require('./routes/adminRoutes');
const aiRoutes = require('./routes/aiRoutes');
const journeyRoutes = require('./routes/journeyRoutes');
const { listStations } = require('./controllers/journeyController');
const { userAuthRouter, adminAuthRouter } = require('./routes/authRoutes');
const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');
const { getRedis } = require('./config/redis');

const app = express();

// Server-Timing: how long the server spent on each request, visible in the browser's
// DevTools (Network > Timing) and readable by the app, so latency is measured, not guessed.
app.use((req, res, next) => {
  const started = process.hrtime.bigint();
  const { writeHead } = res;
  res.writeHead = function writeHeadWithTiming(...args) {
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    // Handlers may add their own parts (e.g. route;dur=12.3) in res.locals.serverTiming.
    const parts = [`app;desc="Patrigamini API";dur=${ms.toFixed(2)}`, ...(res.locals.serverTiming || [])];
    res.setHeader('Server-Timing', parts.join(', '));
    return writeHead.apply(this, args);
  };
  next();
});
// gzip responses over 1 KB (train lists, the React bundle in production). Small JSON
// answers are sent as-is: compressing them would cost more time than it saves.
app.use(compression({ threshold: 1024 }));
app.use(express.json({ limit: '20kb' }));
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
app.use('/api/journeys', journeyRoutes);
app.get('/api/stations', listStations);

// Production: serve the built React app from this same server (one origin, no proxy hop).
// Hashed files in /assets never change, so browsers cache them for a year and never ask
// again; index.html is always revalidated so a new release is picked up immediately.
const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
if (process.env.NODE_ENV === 'production' && fs.existsSync(clientDist)) {
  app.use(
    express.static(clientDist, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    })
  );
  // Every other path is a React route: send the app and let React Router handle it.
  // Not /api (JSON 404s) and not /assets: a file from an older build must get a real 404,
  // not index.html, so the app can notice and reload instead of failing on HTML.
  app.get(/^\/(?!api(\/|$)|assets\/).*/, (req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

app.use(notFound);
app.use(errorHandler);

module.exports = app;
