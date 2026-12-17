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

module.exports = { register, login, logout, me };
