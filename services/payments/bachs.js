// services/payments/bachs.js
// Bachs payment provider (default provider for BmiLink).
// API: https://docs.bachs.io · Bearer secret key (sk_sandbox_… / sk_live_…)
// Sandbox: https://sandbox-api.bachs.io · Production: https://api.bachs.io
// Money is a decimal string at the currency's precision ("29.00").
const { createHmac, timingSafeEqual } = require('crypto');
const httpError = require('../../utils/httpError');

const key = () => process.env.BACHS_API_KEY || '';
const apiBase = () => process.env.BACHS_API_URL || 'https://sandbox-api.bachs.io';

async function call(path, options = {}) {
  const response = await fetch(apiBase() + path, {
    ...options,
    headers: {
      Authorization: 'Bearer ' + key(),
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw httpError(502, 'bachs: ' + (data.detail || response.status));
  return data;
}

module.exports = {
  id: 'bachs',
  label: 'Bachs',
  configured: () => !!key(),

  async createCheckout({ amount, currency, reference, successUrl, cancelUrl, customer }) {
    const data = await call('/v1/checkout-sessions', {
      method: 'POST',
      body: JSON.stringify({
        pricing: { currency, amount: Number(amount).toFixed(2) },
        reference,
        success_url: successUrl,
        cancel_url: cancelUrl,
        customer: customer && customer.email ? { email: customer.email } : undefined,
        metadata: { reference },
      }),
    });
    return { reference, checkoutUrl: data.checkout_url, providerId: data.checkout_id };
  },

  async verify(reference) {
    // Match our reference against the account's payments, newest first.
    const data = await call('/v1/payments?limit=20');
    const payment = (data.items || []).find((item) => item.reference === reference);
    const status = String((payment && payment.status) || '').toLowerCase();
    return { paid: status === 'succeeded' || status === 'successful', reference };
  },

  // X-Bachs-Signature-V2 is "t=<unix>,v1=<hmac>[,v1=…]": HMAC-SHA256 of
  // "<t>.<rawBody>" with the endpoint's signing secret. Deliveries older
  // than 5 minutes are treated as stale.
  webhookEvent(rawBody, headers) {
    const secret = process.env.BACHS_WEBHOOK_SECRET || '';
    if (!secret) return null;
    const parts = String(headers['x-bachs-signature-v2'] || '').split(',').map((part) => part.split('='));
    const timestamp = Number((parts.find(([k]) => k === 't') || [])[1]);
    if (!timestamp || Math.abs(Date.now() / 1000 - timestamp) > 300) return null;
    const expected = createHmac('sha256', secret).update(timestamp + '.' + rawBody).digest('hex');
    const signed = parts.some(([k, v]) =>
      k === 'v1' && v && String(v).length === expected.length &&
      timingSafeEqual(Buffer.from(String(v)), Buffer.from(expected)));
    if (!signed) return null;

    const event = JSON.parse(rawBody);
    if (!['collection.succeeded', 'checkout.completed'].includes(String(event.type || ''))) return null;
    // Our reference (BMI-XXXX-XXXXXXXX) may sit at any depth in the payload.
    const match = JSON.stringify(event.data || {}).match(/BMI-[A-Za-z0-9]+-[A-Fa-f0-9]{8}/);
    return match ? { reference: match[0], paid: true } : null;
  },
};
