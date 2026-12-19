// controllers/paymentController.js
const asyncHandler = require('../utils/asyncHandler');
const paymentService = require('../services/paymentService');

exports.providers = (req, res) => {
  res.json({
    success: true,
    default: process.env.PAYMENT_PROVIDER || 'bachs',
    providers: paymentService.listProviders(),
  });
};

exports.initialize = asyncHandler(async (req, res) => {
  const result = await paymentService.initializePayment({
    user: req.user,
    planKey: req.body.plan,
    providerId: req.body.provider,
    callbackUrl: req.body.callbackUrl || `${req.protocol}://${req.get('host')}/payment.html`,
  });
  res.json({ success: true, ...result });
});

exports.verify = asyncHandler(async (req, res) => {
  const result = await paymentService.verifyPayment({ reference: req.params.reference, user: req.user });
  res.json({ success: true, ...result });
});

// Webhook: raw body + provider signature headers.
exports.webhook = async (req, res) => {
  try {
    const providerId = req.params.provider || 'paystack';
    await paymentService.handleWebhook(providerId, req.body, req.headers, { legacy: !req.params.provider });
    res.sendStatus(200);
  } catch (err) {
    console.error('[payments webhook]', err.message);
    res.sendStatus(err.status === 401 ? 401 : 500);
  }
};
