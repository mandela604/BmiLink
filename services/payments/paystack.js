// services/payments/paystack.js
// Paystack payment provider. API: https://paystack.com/docs/api
// Amounts are minor units (kobo), so the NGN price is multiplied by 100.
const { createHmac, timingSafeEqual } = require('crypto');
const httpError = require('../../utils/httpError');

const key = () => process.env.PAYSTACK_SECRET_KEY || '';
const API = 'https://api.paystack.co';

async function call(path, options = {}) {
  const response = await fetch(API + path, {
    ...options,
    headers: {
      Authorization: 'Bearer ' + key(),
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.status === false) {
    throw httpError(502, 'paystack: ' + (data.message || response.status));
  }
  return data.data;
}

module.exports = {
  id: 'paystack',
  label: 'Paystack',
  configured: () => !!key(),

  async createCheckout({ amount, currency, reference, successUrl, customer }) {
    const data = await call('/transaction/initialize', {
      method: 'POST',
      body: JSON.stringify({
        email: (customer && customer.email) || 'seller@bmilink.local',
        amount: Math.round(Number(amount) * 100),
        currency,
        reference,
        callback_url: successUrl,
        metadata: { reference },
      }),
    });
    return { reference, checkoutUrl: data.authorization_url };
  },

  async verify(reference) {
    const data = await call('/transaction/verify/' + encodeURIComponent(reference));
    return { paid: data.status === 'success', reference, amount: data.amount / 100 };
  },

  // x-paystack-signature is HMAC-SHA512 of the raw body with the secret key.
  webhookEvent(rawBody, headers) {
    const secret = key();
    if (!secret) return null;
    const signature = String(headers['x-paystack-signature'] || '');
    const expected = createHmac('sha512', secret).update(rawBody).digest('hex');
    if (signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
    const event = JSON.parse(rawBody);
    if (event.event !== 'charge.success' || !event.data) return null;
    return { reference: event.data.reference, paid: true };
  },
};
