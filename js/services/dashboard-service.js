// js/services/dashboard-service.js
// Seller dashboard data access, grouped by domain (auth/session, overview,
// products, categories, orders, contacts, broadcast, analytics, activity,
// cart tracker, stores, team, settings, plans, uploads). Every JSON call goes
// through the shared api() client; CSV downloads and multipart image uploads
// use the small raw fetch helper below because api() always sends/parses JSON.

import { api } from '../core/api-client.js';

const DASHBOARD_BASE = '/api/dashboard';

async function rawRequest(path, { method = 'GET', body } = {}) {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  const res = await fetch(DASHBOARD_BASE + path, {
    method,
    credentials: 'include',
    headers: body && !isForm ? { 'Content-Type': 'application/json' } : undefined,
    body: isForm ? body : body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) {
    const err = new Error('Not authenticated');
    err.status = 401;
    throw err;
  }
  return res;
}

/* ── auth / session ── */
export const refreshSession = () => api('/auth/refresh', { method: 'POST' });

/* ── overview ── */
export const getDashboard = () => api('/dashboard/store/dashboard');

/* ── products ── */
export const listProducts = ({ page = 1, limit = 8, category = 'all' } = {}) => {
  const cat = category && category !== 'all' ? `&category=${encodeURIComponent(category)}` : '';
  return api(`/dashboard/products?page=${page}&limit=${limit}${cat}`);
};
export const getProduct    = (id) => api('/dashboard/products/' + encodeURIComponent(id));
export const createProduct = (payload) => api('/dashboard/products', { method: 'POST', body: payload });
export const updateProduct = (id, payload) => api('/dashboard/products/' + encodeURIComponent(id), { method: 'PUT', body: payload });
export const deleteProduct = (id) => api('/dashboard/products/' + encodeURIComponent(id), { method: 'DELETE' });

/* ── categories ── */
export const createCategory = ({ emoji, name }) => api('/dashboard/categories', { method: 'POST', body: { emoji, name } });
export const deleteCategory = (id) => api('/dashboard/categories/' + encodeURIComponent(id), { method: 'DELETE' });

/* ── orders ── */
export const listOrders = ({ page = 1, limit = 10 } = {}) => api(`/dashboard/orders?page=${page}&limit=${limit}`);
export const createOrder = (payload) => api('/dashboard/orders', { method: 'POST', body: payload });
export const deleteOrder = (id) => api('/dashboard/orders/' + encodeURIComponent(id), { method: 'DELETE' });
export const exportOrdersCSV = () => rawRequest('/orders/export');

/* ── contacts ── */
export const listContacts = ({ page = 1, limit = 10 } = {}) => api(`/dashboard/contacts?page=${page}&limit=${limit}`);
export const listContactsForTag = ({ tag = 'all', limit = 500 } = {}) =>
  api(tag && tag !== 'all'
    ? `/dashboard/contacts?tag=${encodeURIComponent(tag)}&limit=${limit}`
    : `/dashboard/contacts?limit=${limit}`);
export const getContactTags = () => api('/dashboard/contacts/tags');
export const createContact  = (payload) => api('/dashboard/contacts', { method: 'POST', body: payload });
export const deleteContact  = (id) => api('/dashboard/contacts/' + encodeURIComponent(id), { method: 'DELETE' });

/* ── broadcast ── */
// Broadcast has no server-side send endpoint: the controller opens WhatsApp
// with a pre-filled message, so it only needs the recipient directory + tags.
export const getBroadcastRecipients = (tag, limit = 500) => listContactsForTag({ tag, limit });
export const getBroadcastTags       = () => getContactTags();

/* ── analytics ── */
export const getAnalytics     = () => api('/dashboard/analytics');
export const exportAnalyticsCSV = () => rawRequest('/analytics/export');

/* ── activity ── */
export const listActivity      = ({ page = 1, limit = 15 } = {}) => api(`/dashboard/activity?page=${page}&limit=${limit}`);
export const simulateActivity  = () => api('/dashboard/activity/simulate', { method: 'POST', body: {} });

/* ── cart tracker ── */
export const listCartSessions  = ({ filter = 'all', page = 1, limit = 15 } = {}) =>
  api(`/dashboard/cart-tracker?filter=${encodeURIComponent(filter)}&page=${page}&limit=${limit}`);
export const simulateCartSession = () => api('/dashboard/cart-tracker/simulate', { method: 'POST', body: {} });

/* ── stores ── */
export const getStoreLink   = (id) => api('/dashboard/stores/' + encodeURIComponent(id) + '/link');
export const listStoreTypes = () => api('/dashboard/store/types');
export const createStore    = (payload) => api('/dashboard/stores', { method: 'POST', body: payload });
export const switchStore    = (id) => api('/dashboard/stores/' + encodeURIComponent(id) + '/switch', { method: 'PUT', body: {} });
export const deleteStore    = (id) => api('/dashboard/stores/' + encodeURIComponent(id), { method: 'DELETE' });

/* ── team ── */
export const listTeam          = () => api('/dashboard/team');
export const createTeamMember  = (payload) => api('/dashboard/team', { method: 'POST', body: payload });
export const updateTeamMember  = (id, payload) => api('/dashboard/team/' + encodeURIComponent(id), { method: 'PUT', body: payload });
export const deleteTeamMember  = (id) => api('/dashboard/team/' + encodeURIComponent(id), { method: 'DELETE' });

/* ── settings ── */
export const getSettings         = () => api('/dashboard/settings');
export const saveStoreIdentity   = (payload) => api('/dashboard/settings/store-identity', { method: 'PUT', body: payload });
export const savePromoBanner     = (payload) => api('/dashboard/settings/promo-banner', { method: 'PUT', body: payload });
export const saveWAGroup         = (payload) => api('/dashboard/settings/wa-group', { method: 'PUT', body: payload });
export const saveCustomDomain    = (domain)  => api('/dashboard/settings/custom-domain', { method: 'PUT', body: { domain } });
export const saveTrackingPixels  = (payload) => api('/dashboard/settings/tracking-pixels', { method: 'PUT', body: payload });
export const savePreferences     = (payload) => api('/dashboard/settings/preferences', { method: 'PUT', body: payload });

/* ── plans ── */
export const downgradePlan = (targetPlan) => api('/dashboard/plans/downgrade', { method: 'POST', body: { targetPlan } });

/* ── uploads ── */
export async function uploadImage(file) {
  const form = new FormData();
  form.append('image', file);
  const res  = await rawRequest('/uploads/image', { method: 'POST', body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || data.message || `Upload failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}
export const deleteImage = (publicId) => api('/dashboard/uploads/image', { method: 'DELETE', body: { publicId } });
