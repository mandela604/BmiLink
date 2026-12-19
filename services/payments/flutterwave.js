// services/payments/flutterwave.js
// Flutterwave payment provider. API: https://developer.flutterwave.com
// Amounts are major units, like the plan prices.
const httpError = require('../../utils/httpError');

const key = () => process.env.FLUTTERWAVE_SECRET_KEY || '';
const API = 'https://api.flutterwave.com/v3';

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
  if (!response.ok || data.status === 'error') {
    throw httpError(502, 'flutterwave: ' + (data.message || response.status));
  }
  return data.data;
}

module.exports = {
  id: 'flutterwave',
  label: 'Flutterwave',
  configured: () => !!key(),

  async createCheckout({ amount, currency, reference, description, successUrl, customer }) {
    const data = await call('/payments', {
      method: 'POST',
      body: JSON.stringify({
        tx_ref: reference,
        amount: Number(amount),
        currency,
        redirect_url: successUrl,
        payment_options: 'card',
        customer: {
          email: (customer && customer.email) || 'seller@bmilink.local',
          name: (customer && customer.name) || 'BmiLink seller',
        },
        customizations: { title: 'BmiLink', description: description || 'Plan upgrade' },
      }),
    });
    return { reference, checkoutUrl: data.link };
  },

  async verify(reference) {
    const data = await call('/transactions/verify_by_reference?tx_ref=' + encodeURIComponent(reference));
    return { paid: data.status === 'successful', reference, amount: data.amount };
  },

  // Flutterwave sends your configured secret hash in the verif-hash header.
  webhookEvent(rawBody, headers) {
    const hash = process.env.FLUTTERWAVE_WEBHOOK_HASH || '';
    if (!hash || String(headers['verif-hash'] || '') !== hash) return null;
    const event = JSON.parse(rawBody);
    const data = event.data || {};
    if (data.status !== 'successful' || !data.tx_ref) return null;
    return { reference: data.tx_ref, paid: true };
  },
};
