const express = require('express');
const router = express.Router();

const authRoutes        = require('./authRoutes');
const dashboardRoutes   = require('./dashboardRoutes');
const adminRoutes       = require('./adminRoutes');
const storeRoutes       = require('./storeRoutes');
const paymentRoutes     = require('./paymentRoutes');
const referralRoutes    = require('./referralRoutes');
const paymentController = require('../controllers/paymentController');

// Legacy Paystack webhook path (kept so the dashboard URL keeps working).
// Raw body is required for signature verification.
router.post('/webhook/payment', express.raw({ type: 'application/json' }), paymentController.webhook);

// Public stats
router.get('/public/stats', async (req, res) => {
  try {
    const User = require('../models/User');
    const totalUsers = await User.countDocuments({ status: 'active' });
    res.json({ totalUsers });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// Feature routes
router.use('/auth', authRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/admin', adminRoutes);
router.use('/stores', storeRoutes);
router.use('/payments', paymentRoutes);
router.use('/referrals', referralRoutes);

module.exports = router;
