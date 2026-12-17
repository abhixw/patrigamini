const express = require('express');
const controller = require('../controllers/adminController');

const router = express.Router();

router.get('/stats', controller.getStats);

module.exports = router;
