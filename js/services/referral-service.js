// js/services/referral-service.js
import { api } from '../core/api-client.js';

export const myReferral = () => api('/referrals/me');
export const redeem     = (code) => api('/referrals/redeem', { method: 'POST', body: { code } });
