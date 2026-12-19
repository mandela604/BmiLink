// routes/referralRoutes.js
const express = require('express');
const referralController = require('../controllers/referralController');
const referralValidators = require('../validators/referralValidators');
const validate = require('../middleware/validate');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.get('/me', protect, referralController.me);
router.post('/redeem', protect, referralValidators.redeem, validate, referralController.redeem);

module.exports = router;
