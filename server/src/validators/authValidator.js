const { body } = require('express-validator');

const email = () =>
  body('email')
    .isString().withMessage('Email is required')
    .bail()
    .trim()
    .toLowerCase()
    .isEmail().withMessage('Enter a valid email address');

const registerRules = [
  body('name')
    .isString().withMessage('Name is required')
    .bail()
    .trim()
    .isLength({ min: 2, max: 50 }).withMessage('Name must be 2 to 50 characters'),
  email(),
  body('password')
    .isString().withMessage('Password is required')
    .bail()
    // bcrypt only uses the first 72 bytes, so longer passwords are rejected rather than truncated
    .isLength({ min: 8, max: 72 }).withMessage('Password must be 8 to 72 characters')
    .bail()
    .matches(/[A-Za-z]/).withMessage('Password must contain a letter')
    .matches(/\d/).withMessage('Password must contain a number'),
];

const loginRules = [
  email(),
  body('password').isString().notEmpty().withMessage('Password is required'),
];

module.exports = { registerRules, loginRules };
