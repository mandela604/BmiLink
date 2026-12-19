// controllers/referralController.js
const asyncHandler = require('../utils/asyncHandler');
const referralService = require('../services/referralService');

exports.me = asyncHandler(async (req, res) => {
  res.json({ success: true, ...(await referralService.getMyReferral(req.user)) });
});

exports.redeem = asyncHandler(async (req, res) => {
  const result = await referralService.redeemCode(req.user, req.body.code);
  res.json({ success: true, ...result });
});

// ── Admin ──
exports.adminList = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  res.json({ success: true, data: await referralService.adminList({ page, limit }) });
});

exports.adminAssign = asyncHandler(async (req, res) => {
  const ref = await referralService.assignCode({
    userId: req.body.userId,
    rewardDays: req.body.rewardDays,
    maxUses: req.body.maxUses,
    adminId: req.admin ? req.admin.id : 'admin',
  });
  res.status(201).json({ success: true, data: ref });
});

exports.adminToggle = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await referralService.toggleCode(req.params.id) });
});
