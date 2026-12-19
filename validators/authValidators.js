// validators/authValidators.js
// Input rules for every auth endpoint. Routes pair these with middleware/validate.
const { body } = require('express-validator');

const email = (field = 'email') => body(field)
  .isEmail().withMessage('A valid email is required')
  .customSanitizer((v) => String(v || '').toLowerCase().trim());

exports.register = [
  body('name').trim().isLength({ min: 2, max: 100 }).withMessage('Name must be 2-100 characters'),
  email(),
  body('password').isLength({ min: 8, max: 128 }).withMessage('Password must be at least 8 characters'),
  body('storeName').trim().isLength({ min: 2, max: 50 }).withMessage('Store name must be 2-50 characters'),
  body('waNumber').optional({ values: 'falsy' }).isString().isLength({ max: 20 }),
  body('city').optional({ values: 'falsy' }).isString().isLength({ max: 100 }),
  body('storeEmoji').optional({ values: 'falsy' }).isString().isLength({ max: 10 }),
  body('storeType').optional({ values: 'falsy' }).isString().isLength({ max: 50 }),
];

exports.login = [
  email(),
  body('password').isString().notEmpty().withMessage('Password is required'),
];

exports.forgotPassword = [email()];

exports.resetPassword = [
  body('token').isString().notEmpty().withMessage('Token is required'),
  body('newPassword').isLength({ min: 8, max: 128 }).withMessage('Password must be at least 8 characters'),
];

exports.teamLogin = [
  body('wa').trim().matches(/^[0-9+\-\s]{7,20}$/).withMessage('A valid WhatsApp number is required'),
  body('password').isString().notEmpty().withMessage('Password is required'),
  body('storeId').optional({ values: 'falsy' }).isString(),
];

exports.googleCallback = [
  body('code').optional({ values: 'falsy' }).isString(),
  body('idToken').optional({ values: 'falsy' }).isString(),
  body().custom((value) => {
    if (!value.code && !value.idToken) throw new Error('code or idToken is required');
    return true;
  }),
];
