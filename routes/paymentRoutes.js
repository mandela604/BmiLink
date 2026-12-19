// routes/paymentRoutes.js
const express = require('express');
const paymentController = require('../controllers/paymentController');
const paymentValidators = require('../validators/paymentValidators');
const validate = require('../middleware/validate');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.get('/providers', paymentController.providers);
router.post('/initialize', protect, paymentValidators.initialize, validate, paymentController.initialize);
router.get('/verify/:reference', protect, paymentValidators.verify, validate, paymentController.verify);

// Public but signature-verified; needs the raw body.
router.post('/webhook/:provider', express.raw({ type: 'application/json' }), paymentValidators.webhook, validate, paymentController.webhook);

module.exports = router;
