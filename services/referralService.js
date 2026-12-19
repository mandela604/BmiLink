// services/referralService.js
// Personal referral codes: generate, redeem, reward, and admin assignment.
const crypto = require('crypto');
const User = require('../models/User');
const ReferralCode = require('../models/ReferralCode');
const httpError = require('../utils/httpError');

function randomCode(name = '') {
  const base = String(name).replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 4) || 'BMI';
  return base + '-' + crypto.randomBytes(3).toString('hex').toUpperCase();
}

// Every user has exactly one ReferralCode document (created lazily).
async function ensureUserCode(user) {
  let code = user.referralCode;

  if (code) {
    const existing = await ReferralCode.findOne({ code });
    if (existing) return code;
  }

  if (!code) {
    for (let i = 0; i < 5 && !code; i++) {
      const candidate = randomCode(user.name);
      if (await ReferralCode.exists({ code: candidate })) continue;
      if (await User.exists({ referralCode: candidate })) continue;
      code = candidate;
    }
    if (!code) throw httpError(500, 'Could not generate a referral code');
    user.referralCode = code;
    await user.save();
  }

  await ReferralCode.create({ code, ownerId: user.id, ownerName: user.name, createdBy: 'self' });
  return code;
}

async function getMyReferral(user) {
  const code = await ensureUserCode(user);
  const doc = await ReferralCode.findOne({ code }).lean();
  return {
    code,
    rewardDays: doc?.rewardDays ?? 7,
    used: doc?.used ?? 0,
    maxUses: doc?.maxUses ?? null,
    active: doc?.active ?? true,
    bonusDays: user.bonusDays || 0,
  };
}

async function redeemCode(user, rawCode) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) throw httpError(400, 'Referral code is required');
  if (user.referredBy) throw httpError(400, 'You have already used a referral code');

  const ref = await ReferralCode.findOne({ code });
  if (!ref || !ref.active) throw httpError(400, 'Invalid referral code');
  if (ref.expiresAt && ref.expiresAt < new Date()) throw httpError(400, 'Referral code has expired');
  if (ref.maxUses && ref.used >= ref.maxUses) throw httpError(400, 'Referral code is used up');
  if (ref.ownerId === user.id) throw httpError(400, 'You cannot use your own referral code');
  if (ref.uses.some((u) => u.userId === user.id)) throw httpError(400, 'You have already used this code');

  const owner = await User.findOne({ id: ref.ownerId });

  user.referredBy = ref.ownerId;
  await user.save();

  ref.used += 1;
  ref.uses.push({ userId: user.id });
  await ref.save();

  // Reward the referrer: bonus days are added when their plan next activates
  if (owner) {
    owner.bonusDays = (owner.bonusDays || 0) + ref.rewardDays;
    await owner.save();
  }

  return { code, rewardDays: ref.rewardDays, ownerName: owner?.name || ref.ownerName || '' };
}

// Admin: create (or re-activate) a code for a user.
async function assignCode({ userId, rewardDays = 7, maxUses = null, adminId = 'admin' }) {
  const user = await User.findOne({ id: userId });
  if (!user) throw httpError(404, 'User not found');

  let ref = await ReferralCode.findOne({ ownerId: user.id });
  if (ref) {
    ref.active = true;
    ref.rewardDays = rewardDays || ref.rewardDays;
    if (maxUses !== undefined) ref.maxUses = maxUses;
    await ref.save();
    return ref;
  }

  const code = await ensureUserCode(user);
  ref = await ReferralCode.findOne({ code });
  if (!ref) ref = await ReferralCode.create({ code, ownerId: user.id, ownerName: user.name, rewardDays, maxUses, createdBy: adminId });
  return ref;
}

async function adminList({ page = 1, limit = 20 } = {}) {
  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    ReferralCode.find({}).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    ReferralCode.countDocuments({}),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) || 1 };
}

async function toggleCode(id) {
  const ref = await ReferralCode.findOne({ id });
  if (!ref) throw httpError(404, 'Referral code not found');
  ref.active = !ref.active;
  await ref.save();
  return ref;
}

module.exports = { ensureUserCode, getMyReferral, redeemCode, assignCode, adminList, toggleCode };
