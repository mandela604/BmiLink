// js/services/marketing-service.js
// Public marketing-site API calls used by pages/index.html: platform stats,
// pricing plans and promo banners. All requests go through the shared client.
import { api } from '../core/api-client.js';

/* Platform-wide counters shown on the landing page (hero / CTA user counts). */
export const getPublicStats = () => api('/public/stats');

/* Pricing plans rendered into the pricing grid. */
export const getPlans = () => api('/plans');

/* Active promo banners managed from the admin dashboard. */
export const getPublicPromoBanners = () => api('/admin/promo-banners/public');
