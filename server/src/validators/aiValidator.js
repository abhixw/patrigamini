const { body } = require('express-validator');

const aiSearchRules = [
  body('query')
    .isString().withMessage('Describe your journey in a sentence')
    .bail()
    .trim()
    .isLength({ min: 3, max: 200 }).withMessage('The description must be 3 to 200 characters'),
];

module.exports = { aiSearchRules };
