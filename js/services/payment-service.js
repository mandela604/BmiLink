// js/services/payment-service.js
// Frontend service for plan checkout: provider discovery, checkout
// initialization and payment verification.
import { api } from '../core/api-client.js';

export const getProviders = () => api('/payments/providers');

export const initializePayment = (plan, provider) =>
  api('/payments/initialize', {
    method: 'POST',
    body: provider ? { plan, provider } : { plan },
  });

export const verifyPayment = (reference) =>
  api('/payments/verify/' + encodeURIComponent(reference));
