const asyncHandler = require('../utils/asyncHandler');
const authService = require('../services/authService');
const { readSession } = require('../middleware/auth');
const { setAuthCookie, clearAuthCookie } = require('../utils/auth');

const register = asyncHandler(async (req, res) => {
  const { name, email, password } = req.body;
  const user = await authService.register({ name, email, password });
  setAuthCookie(res, user, 'user');
  res.status(201).json({ success: true, data: user });
});

// Admin sign-up: signs the new admin in to the admin portal only.
const registerAdmin = asyncHandler(async (req, res) => {
  const { name, email, password, inviteCode } = req.body;
  const admin = await authService.registerAdmin({ name, email, password, inviteCode });
  setAuthCookie(res, admin, 'admin');
  res.status(201).json({ success: true, data: admin });
});

// Lets the admin sign-up page say up front whether sign-up is on (never reveals the code).
const adminSignupStatus = (req, res) => {
  res.json({ success: true, data: { enabled: authService.adminSignupEnabled() } });
};

// login/logout/me are created per portal: the user portal and the admin portal use the
// same logic with different cookies and roles.
const login = (portal) =>
  asyncHandler(async (req, res) => {
    const user = await authService.login(req.body, portal);
    setAuthCookie(res, user, portal);
    res.json({ success: true, data: user });
  });

const logout = (portal) => (req, res) => {
  clearAuthCookie(res, portal);
  res.json({ success: true, data: null });
};

// Returns the signed-in account, or null (200, not 401) so the app can check on page load
// without logging an error for every visitor who isn't signed in.
const me = (portal) =>
  asyncHandler(async (req, res) => {
    const { user } = await readSession(req, portal);
    res.json({ success: true, data: user || null });
  });

module.exports = { register, registerAdmin, adminSignupStatus, login, logout, me };
