// validators/referralValidators.js
const { body } = require('express-validator');

exports.redeem = [
  body('code')
    .trim()
    .isLength({ min: 3, max: 20 }).withMessage('Invalid referral code')
    .matches(/^[A-Za-z0-9-]+$/).withMessage('Invalid referral code'),
];

exports.assign = [
  body('userId').isString().notEmpty().withMessage('userId is required'),
  body('rewardDays').optional({ values: 'falsy' }).isInt({ min: 1, max: 365 }).toInt(),
  body('maxUses').optional({ values: 'null' }).isInt({ min: 1 }).toInt(),
];
