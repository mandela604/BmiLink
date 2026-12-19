// js/services/admin-service.js
// Admin console API calls: auth, dashboard, users, stores, plans,
// subscriptions, coupons, promo banners, announcements, support tickets,
// verifications, analytics, platform settings, audit logs and referrals.
import { api } from '../core/api-client.js';

/* ── Error reporting ────────────────────────────────────────────────
   Most admin screens treat a failed call as "nothing to render" (they do
   `if (!res?.success) return;`). To keep that contract, calls resolve to
   null on failure and a handler registered by the controller reports the
   error (login screen on 401, toast otherwise). Auth calls reject
   instead, so the login form can show the server message inline. */
let onError = null;
export function setErrorHandler(fn) { onError = fn; }

async function request(path, opts) {
  try {
    return await api(path, opts);
  } catch (err) {
    console.error('Admin API error:', err.message);
    if (onError) onError(err);
    return null;
  }
}

const get  = (path)       => request(path);
const post = (path, body) => request(path, { method: 'POST', body });
const put  = (path, body) => request(path, { method: 'PUT', body });
const del  = (path)       => request(path, { method: 'DELETE' });

function getPaged(path, params = {}) {
  const qs = new URLSearchParams(
    Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined))
  ).toString();
  return get(`${path}?${qs}`);
}

/* ── Admin auth (login screen + session bootstrap) ── */
export const adminAuth = {
  login:  (email, password) => api('/admin/auth/login', { method: 'POST', body: { email, password } }),
  logout: ()               => api('/admin/auth/logout', { method: 'POST' }),
  me:     ()               => api('/admin/auth/me'),
};

/* ── Dashboard ── */
export const adminDashboard = {
  summary: () => get('/admin/dashboard'),
};

/* ── Users ── */
export const adminUsers = {
  list:       (params)      => getPaged('/admin/users', params),
  get:        (id)          => get(`/admin/users/${id}`),
  create:     (payload)     => post('/admin/users', payload),
  update:     (id, payload) => put(`/admin/users/${id}`, payload),
  changePlan: (id, payload) => put(`/admin/users/${id}/plan`, payload),
  suspend:    (id, payload) => put(`/admin/users/${id}/suspend`, payload),
  remove:     (id)          => del(`/admin/users/${id}`),
};

/* ── Stores ── */
export const adminStores = {
  list:         (params)      => getPaged('/admin/stores', params),
  get:          (id)          => get(`/admin/stores/${id}`),
  update:       (id, payload) => put(`/admin/stores/${id}`, payload),
  toggleStatus: (id)          => put(`/admin/stores/${id}/status`, {}),
  remove:       (id)          => del(`/admin/stores/${id}`),
};

/* ── Plans ── */
export const adminPlans = {
  list:    ()      => get('/admin/plans'),
  saveAll: (plans) => put('/admin/plans', plans),
};

/* ── Subscriptions ── */
export const adminSubscriptions = {
  list: (params) => getPaged('/admin/subscriptions', params),
};

/* ── Coupons ── */
export const adminCoupons = {
  list:     (params)      => getPaged('/admin/coupons', params),
  get:      (id)          => get(`/admin/coupons/${id}`),
  create:   (payload)     => post('/admin/coupons', payload),
  update:   (id, payload) => put(`/admin/coupons/${id}`, payload),
  toggle:   (id)          => post(`/admin/coupons/${id}/toggle`, {}),
  remove:   (id)          => del(`/admin/coupons/${id}`),
  validate: (code, plan)  => post('/admin/coupons/validate', { code, plan }),
};

/* ── Promo banners ── */
export const adminPromo = {
  list:   ()       => get('/admin/promo-banners'),
  create: (banner) => post('/admin/promo-banners', banner),
  remove: (id)     => del(`/admin/promo-banners/${id}`),
};

/* ── Announcements ── */
export const adminAnnouncements = {
  list:   ()        => get('/admin/announcements'),
  create: (payload) => post('/admin/announcements', payload),
  remove: (id)      => del(`/admin/announcements/${id}`),
};

/* ── Support tickets ── */
export const adminTickets = {
  list:   (params)      => getPaged('/admin/tickets', params),
  get:    (id)          => get(`/admin/tickets/${id}`),
  update: (id, payload) => put(`/admin/tickets/${id}`, payload),
};

/* ── Store verifications ── */
export const adminVerifications = {
  list:   (params)      => getPaged('/admin/verifications', params),
  get:    (id)          => get(`/admin/verifications/${id}`),
  review: (id, payload) => put(`/admin/verifications/${id}`, payload),
  revoke: (id)          => put(`/admin/verifications/${id}/revoke`, {}),
};

/* ── Analytics ── */
export const adminAnalytics = {
  overview: () => get('/admin/analytics'),
};

/* ── Platform settings ── */
export const adminSettings = {
  get:               ()            => get('/admin/settings'),
  save:              (payload)     => put('/admin/settings', payload),
  toggleFeatureFlag: (id, enabled) => put(`/admin/settings/feature-flag/${id}`, { enabled }),
};

/* ── Audit logs ── */
export const adminLogs = {
  list: (params) => getPaged('/admin/audit-logs', params),
};

/* ── Referrals ── */
export const adminReferrals = {
  list:   ()        => get('/admin/referrals'),
  assign: (payload) => post('/admin/referrals', payload),
  toggle: (id)      => put(`/admin/referrals/${id}/toggle`),
};
