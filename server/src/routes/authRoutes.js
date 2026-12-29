const express = require('express');
const validate = require('../middleware/validate');
const rateLimit = require('../middleware/rateLimit');
const controller = require('../controllers/authController');
const inviteController = require('../controllers/inviteController');
const {
  registerRules,
  adminRegisterRules,
  checkInviteRules,
  acceptInviteRules,
  loginRules,
} = require('../validators/authValidator');

// Slows down password guessing: 10 attempts per minute per client.
const authLimit = rateLimit({ name: 'auth', limit: 10, windowSeconds: 60 });

// User portal: /api/auth/*
const userAuthRouter = express.Router();
userAuthRouter.post('/register', authLimit, registerRules, validate, controller.register);
userAuthRouter.post('/login', authLimit, loginRules, validate, controller.login('user'));
userAuthRouter.post('/logout', controller.logout('user'));
userAuthRouter.get('/me', controller.me('user'));

// Admin portal: /api/admin/auth/*. New admins join with a one-time invite link from an
// existing admin, or with the server's shared ADMIN_INVITE_CODE if that is set.
const adminAuthRouter = express.Router();
adminAuthRouter.post('/invite/check', authLimit, checkInviteRules, validate, inviteController.checkInvite);
adminAuthRouter.post('/invite/accept', authLimit, acceptInviteRules, validate, inviteController.acceptInvite);
adminAuthRouter.get('/register', controller.adminSignupStatus);
adminAuthRouter.post('/register', authLimit, adminRegisterRules, validate, controller.registerAdmin);
adminAuthRouter.post('/login', authLimit, loginRules, validate, controller.login('admin'));
adminAuthRouter.post('/logout', controller.logout('admin'));
adminAuthRouter.get('/me', controller.me('admin'));

module.exports = { userAuthRouter, adminAuthRouter };
