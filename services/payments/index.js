// services/payments/index.js
// Payment providers. PAYMENT_PROVIDER picks the gateway: bachs (default),
// paystack or flutterwave. Every provider exposes the same tiny interface:
//
//   id, label, configured()
//   createCheckout({ amount, currency, reference, description, successUrl, cancelUrl, customer })
//   verify(reference) -> { paid, reference, amount? }
//   webhookEvent(rawBody, headers) -> { reference, paid } | null
//
// Keys live in the environment only, never in the client.
const bachs = require('./bachs');
const paystack = require('./paystack');
const flutterwave = require('./flutterwave');

const PROVIDERS = { bachs, paystack, flutterwave };

function getPaymentProvider(id) {
  return PROVIDERS[id || process.env.PAYMENT_PROVIDER || 'bachs'] || PROVIDERS.bachs;
}

// Every gateway the app can offer, with whether its key is configured.
function listPaymentProviders() {
  return Object.values(PROVIDERS).map((p) => ({ id: p.id, label: p.label, configured: p.configured() }));
}

module.exports = { PROVIDERS, getPaymentProvider, listPaymentProviders };
