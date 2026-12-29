const express = require('express');
const validate = require('../middleware/validate');
const rateLimit = require('../middleware/rateLimit');
const controller = require('../controllers/authController');
const { registerRules, adminRegisterRules, loginRules } = require('../validators/authValidator');

// Slows down password guessing: 10 attempts per minute per client.
const authLimit = rateLimit({ name: 'auth', limit: 10, windowSeconds: 60 });

// User portal: /api/auth/*
const userAuthRouter = express.Router();
userAuthRouter.post('/register', authLimit, registerRules, validate, controller.register);
userAuthRouter.post('/login', authLimit, loginRules, validate, controller.login('user'));
userAuthRouter.post('/logout', controller.logout('user'));
userAuthRouter.get('/me', controller.me('user'));

// Admin portal: /api/admin/auth/*. The only way to create an admin account is sign-up
// with the server's ADMIN_INVITE_CODE (or the seed script, for local sample data).
const adminAuthRouter = express.Router();
adminAuthRouter.get('/register', controller.adminSignupStatus);
adminAuthRouter.post('/register', authLimit, adminRegisterRules, validate, controller.registerAdmin);
adminAuthRouter.post('/login', authLimit, loginRules, validate, controller.login('admin'));
adminAuthRouter.post('/logout', controller.logout('admin'));
adminAuthRouter.get('/me', controller.me('admin'));

module.exports = { userAuthRouter, adminAuthRouter };
