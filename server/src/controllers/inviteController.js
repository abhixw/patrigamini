const asyncHandler = require('../utils/asyncHandler');
const inviteService = require('../services/inviteService');
const { setAuthCookie } = require('../utils/auth');

// Admin portal: manage invites.
const createInvite = asyncHandler(async (req, res) => {
  const result = await inviteService.createInvite({ email: req.body.email }, req.user);
  res.status(201).json({ success: true, data: result });
});

const listInvites = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await inviteService.listInvites() });
});

const revokeInvite = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await inviteService.revokeInvite(req.params.id) });
});

// Public: the invite link page. The token travels in the request body, never in a URL,
// so it doesn't end up in server or proxy logs.
const checkInvite = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await inviteService.checkInvite(req.body.token) });
});

const acceptInvite = asyncHandler(async (req, res) => {
  const { token, name, password } = req.body;
  const admin = await inviteService.acceptInvite({ token, name, password });
  setAuthCookie(res, admin, 'admin');
  res.status(201).json({ success: true, data: admin });
});

module.exports = { createInvite, listInvites, revokeInvite, checkInvite, acceptInvite };
