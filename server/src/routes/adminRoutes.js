const express = require('express');
const { param } = require('express-validator');
const controller = require('../controllers/adminController');
const inviteController = require('../controllers/inviteController');
const validate = require('../middleware/validate');
const { requireAdmin } = require('../middleware/auth');
const { inviteRules } = require('../validators/authValidator');

const router = express.Router();

router.get('/stats', requireAdmin, controller.getStats);

// Admin invites: only a signed-in admin can invite, list or revoke.
router.get('/invites', requireAdmin, inviteController.listInvites);
router.post('/invites', requireAdmin, inviteRules, validate, inviteController.createInvite);
router.patch(
  '/invites/:id/revoke',
  requireAdmin,
  param('id').isMongoId().withMessage('Invalid invite id'),
  validate,
  inviteController.revokeInvite
);

module.exports = router;
