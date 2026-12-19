// js/services/store-service.js
import { api } from '../core/api-client.js';

export const saveTheme = (accent) => api('/dashboard/settings/theme', { method: 'PUT', body: { accent } });
