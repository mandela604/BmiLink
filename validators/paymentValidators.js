// validators/paymentValidators.js
const { body, param } = require('express-validator');

const PROVIDERS = ['bachs', 'paystack', 'flutterwave'];

exports.initialize = [
  body('plan').isIn(['pro', 'business']).withMessage('Plan must be "pro" or "business"'),
  body('provider').optional({ values: 'falsy' }).isIn(PROVIDERS).withMessage('Unknown payment provider'),
  body('callbackUrl').optional({ values: 'falsy' }).isURL({ require_tld: false }).withMessage('callbackUrl must be a valid URL'),
];

exports.verify = [
  param('reference').matches(/^[A-Za-z0-9._-]{4,80}$/).withMessage('Invalid payment reference'),
];

exports.webhook = [
  param('provider').isIn(PROVIDERS).withMessage('Unknown payment provider'),
];
