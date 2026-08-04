import axios from 'axios';

/**
 * Shared Axios instance. All API calls should go through this so that
 * baseURL and credential handling stay consistent app-wide.
 *
 * withCredentials: true is required so the HTTP-only JWT cookie
 * (added in Phase 2) is sent with every request.
 */
const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api',
  withCredentials: true,
});

export default api;
