// js/services/auth-service.js
import { api } from '../core/api-client.js';

export const register       = (payload) => api('/auth/register', { method: 'POST', body: payload });
export const login          = (email, password) => api('/auth/login', { method: 'POST', body: { email, password } });
export const logout         = () => api('/auth/logout', { method: 'POST' });
export const me             = () => api('/auth/me');
export const refresh        = () => api('/auth/refresh', { method: 'POST' });
export const forgotPassword = (email) => api('/auth/forgot-password', { method: 'POST', body: { email } });
export const resetPassword  = (token, newPassword) => api('/auth/reset-password', { method: 'POST', body: { token, newPassword } });
export const teamLogin      = (payload) => api('/auth/team-login', { method: 'POST', body: payload });
export const publicStats    = () => api('/public/stats');

export const googleAuthUrl = (next) => api('/auth/google/url?next=' + encodeURIComponent(next || ''));
export const googleCallback = (payload) => api('/auth/google/callback', { method: 'POST', body: payload });
