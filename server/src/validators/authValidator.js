const { body } = require('express-validator');

const email = () =>
  body('email')
    .isString().withMessage('Email is required')
    .bail()
    .trim()
    .toLowerCase()
    .isEmail().withMessage('Enter a valid email address');

const name = () =>
  body('name')
    .isString().withMessage('Name is required')
    .bail()
    .trim()
    .isLength({ min: 2, max: 50 }).withMessage('Name must be 2 to 50 characters');

const newPassword = () =>
  body('password')
    .isString().withMessage('Password is required')
    .bail()
    // bcrypt only uses the first 72 bytes, so longer passwords are rejected rather than truncated
    .isLength({ min: 8, max: 72 }).withMessage('Password must be 8 to 72 characters')
    .bail()
    .matches(/[A-Za-z]/).withMessage('Password must contain a letter')
    .matches(/\d/).withMessage('Password must contain a number');

const registerRules = [name(), email(), newPassword()];

// The same account rules, plus the invite code that only the server owner hands out.
const adminRegisterRules = [
  ...registerRules,
  body('inviteCode')
    .isString().withMessage('Admin invite code is required')
    .bail()
    .trim()
    .notEmpty().withMessage('Admin invite code is required')
    .isLength({ max: 200 }).withMessage('Admin invite code is too long'),
];

// Admin invites: the admin enters an email; the new admin opens the link and sets a
// name and password. The token is 43 characters (32 random bytes, base64url).
const inviteRules = [email()];
const inviteToken = () =>
  body('token')
    .isString().withMessage('The invite link is incomplete')
    .bail()
    .isLength({ min: 20, max: 100 }).withMessage('The invite link is incomplete');
const checkInviteRules = [inviteToken()];
const acceptInviteRules = [inviteToken(), name(), newPassword()];

const loginRules = [
  email(),
  body('password').isString().notEmpty().withMessage('Password is required'),
];

module.exports = { registerRules, adminRegisterRules, inviteRules, checkInviteRules, acceptInviteRules, loginRules };
