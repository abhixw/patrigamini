const express = require('express');
const cors = require('cors');
const morgan = require('morgan');


const app = express();

app.use(express.json());
app.use(cors());
app.use(morgan('dev'));

// Health route
app.get('/api/health', (req, res) => {
  res.json({ success: true, data: { status: 'ok' } });
});

module.exports = app;