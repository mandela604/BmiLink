// routes/authRoutes.js
// Wiring only: validators gate input, controllers handle the request.
const express = require('express');
const authController = require('../controllers/authController');
const authValidators = require('../validators/authValidators');
const validate = require('../middleware/validate');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.post('/register', authValidators.register, validate, authController.register);
router.post('/login', authValidators.login, validate, authController.login);
router.post('/logout', authController.logout);
router.post('/forgot-password', authValidators.forgotPassword, validate, authController.forgotPassword);
router.post('/reset-password', authValidators.resetPassword, validate, authController.resetPassword);
router.get('/me', protect, authController.me);
router.post('/refresh', authController.refresh);
router.post('/team-login', authValidators.teamLogin, validate, authController.teamLogin);

// Google OAuth
router.get('/google/url', authController.googleUrl);
router.post('/google/callback', authValidators.googleCallback, validate, authController.googleCallback);

module.exports = router;
