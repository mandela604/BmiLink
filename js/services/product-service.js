// js/services/product-service.js
// Public storefront data for the product page: store by slug, product detail,
// categories, related products and lightweight analytics. Reads unwrap the
// API's { success, data } envelope and resolve to null on failure, matching
// the behaviour of the page's original inline fetch helpers.
import { api } from '../core/api-client.js';

function unwrap(res) {
  if (res && typeof res === 'object' && 'success' in res) {
    return res.success ? (res.data !== undefined ? res.data : res) : null;
  }
  return res;
}

async function get(path) {
  try {
    return unwrap(await api(path));
  } catch (e) {
    console.error('[API]', path, e.message);
    return null;
  }
}

export const getStore      = (slug) => get(`/stores/${encodeURIComponent(slug)}`);
export const getProduct    = (slug, id) => get(`/stores/${encodeURIComponent(slug)}/products/${encodeURIComponent(id)}`);
export const getCategories = (slug) => get(`/stores/${encodeURIComponent(slug)}/categories`);
export const getRelated    = (slug, productId) => get(`/stores/${encodeURIComponent(slug)}/related/${encodeURIComponent(productId)}`);

// Analytics are fire-and-forget: failures must never break the page.
export const trackProductView = (productId, storeSlug) =>
  api('/stores/analytics/view', { method: 'POST', body: { productId, storeSlug } }).catch(() => {});

export const trackOrderTap = (productId, storeSlug) =>
  api('/stores/analytics/order-tap', { method: 'POST', body: { productId, storeSlug } }).catch(() => {});
