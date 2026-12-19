// services/paymentService.js
// Provider-agnostic checkout: initialize, verify, webhook. Bachs is the
// default gateway (PAYMENT_PROVIDER). Fulfilment upgrades the user's plan and
// keeps the denormalised plan on their stores in sync.
const crypto = require('crypto');
const User = require('../models/User');
const Store = require('../models/Store');
const Plan = require('../models/Plan');
const PaymentTransaction = require('../models/PaymentTransaction');
const { getPaymentProvider, listPaymentProviders } = require('./payments');
const httpError = require('../utils/httpError');

const DEFAULT_PRICES = { pro: 5000, business: 12000 }; // NGN, used when the Plan collection is empty
const PLAN_DAYS = 30;

async function planPrice(planKey) {
  const plan = await Plan.findOne({ key: planKey }).lean();
  const price = Number(plan && plan.price);
  return Number.isFinite(price) && price > 0 ? price : DEFAULT_PRICES[planKey];
}

function newReference() {
  return 'BMI-' + Date.now().toString(36).toUpperCase() + '-' + crypto.randomBytes(4).toString('hex').toUpperCase();
}

function listProviders() {
  return listPaymentProviders();
}

async function initializePayment({ user, planKey, providerId, callbackUrl }) {
  const provider = getPaymentProvider(providerId);
  if (!provider.configured()) throw httpError(503, `${provider.label} is not configured yet`);

  const amount = await planPrice(planKey);
  if (!amount) throw httpError(400, 'Invalid plan');

  const reference = newReference();
  await PaymentTransaction.create({
    reference,
    userId: user.id,
    plan: planKey,
    amount,
    provider: provider.id,
    status: 'pending',
  });

  const successUrl = callbackUrl || `${process.env.FRONTEND_URL || ''}/payment.html`;
  const checkout = await provider.createCheckout({
    amount,
    currency: 'NGN',
    reference,
    description: `BmiLink ${planKey} plan`,
    successUrl,
    cancelUrl: successUrl,
    customer: { email: user.email, name: user.name },
  });

  return {
    authorizationUrl: checkout.checkoutUrl,
    reference,
    amount,
    plan: planKey,
    provider: provider.id,
    providerLabel: provider.label,
  };
}

// Idempotent: the same reference can only be applied once.
async function applyPlan({ userId, planKey, reference }) {
  if (!['pro', 'business'].includes(planKey)) throw httpError(400, 'Invalid plan');
  if (!reference) throw httpError(400, 'Missing payment reference');

  const user = await User.findOne({ id: userId });
  if (!user) throw httpError(404, 'User not found');
  if (user.lastPaystackRef === reference) return { user, already: true };

  const bonusDays = user.bonusDays || 0;
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + PLAN_DAYS + bonusDays);

  user.plan = planKey;
  user.planExpiresAt = expiresAt;
  user.pendingPlan = null;
  user.lastPaystackRef = reference;
  user.bonusDays = 0; // referral bonus consumed
  await user.save();

  // Stores carry a denormalised copy of the owner's plan for fast reads
  await Store.updateMany({ ownerId: user.id }, { plan: planKey, planExpiry: expiresAt });

  return { user, already: false };
}

async function fulfilTransaction(tx) {
  if (tx.status === 'success') {
    const user = await User.findOne({ id: tx.userId });
    return { user, already: true };
  }
  tx.status = 'success';
  tx.fulfilledAt = new Date();
  await tx.save();
  return applyPlan({ userId: tx.userId, planKey: tx.plan, reference: tx.reference });
}

async function verifyPayment({ reference, user }) {
  const tx = await PaymentTransaction.findOne({ reference });
  if (!tx) throw httpError(404, 'Payment not found');
  if (tx.userId !== user.id) throw httpError(403, 'This payment belongs to another account');

  const provider = getPaymentProvider(tx.provider);
  const result = await provider.verify(reference);
  if (!result.paid) throw httpError(400, 'Payment was not successful');

  const { user: updated, already } = await fulfilTransaction(tx);
  return {
    already,
    plan: updated.plan,
    expiresAt: updated.planExpiresAt,
    provider: provider.id,
    user: updated.toSafeJSON(),
  };
}

async function handleWebhook(providerId, rawBody, headers, { legacy = false } = {}) {
  const provider = getPaymentProvider(providerId);

  let event;
  try {
    event = provider.webhookEvent(rawBody, headers);
  } catch {
    event = null;
  }
  if (!event || !event.paid) return { ignored: true };

  const tx = await PaymentTransaction.findOne({ reference: event.reference });
  if (tx) return fulfilTransaction(tx);

  // Legacy Paystack webhook: older checkouts carried userId/plan in metadata
  // and predate PaymentTransaction records.
  if (legacy && provider.id === 'paystack') {
    try {
      const payload = JSON.parse(Buffer.from(rawBody).toString('utf8'));
      const data = payload.data || {};
      const meta = data.metadata || {};
      if (meta.userId && ['pro', 'business'].includes(meta.plan) && data.reference) {
        return applyPlan({ userId: meta.userId, planKey: meta.plan, reference: data.reference });
      }
    } catch { /* fall through */ }
  }

  console.warn('[payments] webhook for unknown reference', event.reference);
  return { ignored: true };
}

module.exports = {
  planPrice,
  listProviders,
  initializePayment,
  verifyPayment,
  handleWebhook,
  applyPlan,
};
