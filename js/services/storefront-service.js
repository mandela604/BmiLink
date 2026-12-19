// js/services/storefront-service.js
// Public storefront API calls used by pages/store.html (store data, products,
// categories, promo banner, analytics tracking, cart sessions and orders).
import { api } from '../core/api-client.js';

/* ── STOREFRONT DATA ── */
export const getStore = (slug) => api('/stores/' + encodeURIComponent(slug));

export const getStoreProducts = (slug, { page, limit = 50, category, search } = {}) => {
  const params = new URLSearchParams();
  if (page)     params.set('page', page);
  if (limit)    params.set('limit', limit);
  if (category) params.set('category', category);
  if (search)   params.set('search', search);
  const qs = params.toString();
  return api('/stores/' + encodeURIComponent(slug) + '/products' + (qs ? '?' + qs : ''));
};

export const getStoreCategories = (slug) => api('/stores/' + encodeURIComponent(slug) + '/categories');

/* Admin-managed promo banners shown on the store page */
export const getPublicPromoBanners = () => api('/admin/promo-banners/public');

/* ── ANALYTICS TRACKING ── */
export const trackStoreView = ({ storeSlug, productId }) =>
  api('/stores/analytics/view', { method: 'POST', body: { storeSlug, productId } });

export const trackOrderTap = ({ storeSlug, productId, actionType }) =>
  api('/stores/analytics/order-tap', { method: 'POST', body: { storeSlug, productId, actionType } });

export const trackCartSession = (payload) =>
  api('/stores/cart/session', { method: 'POST', body: payload });

/* ── ORDERS ── */
export const createOrder = (payload) =>
  api('/stores/orders', { method: 'POST', body: payload });
