/** Shared e2e settings, imported by the config, teardown and tests. */
export const E2E_MONGO_URI = process.env.E2E_MONGO_URI || 'mongodb://127.0.0.1:27017/clf-e2e-test';
export const API_PORT = 5199;
export const WEB_PORT = 5198;
export const API_URL = `http://localhost:${API_PORT}/api`;
export const WEB_URL = `http://localhost:${WEB_PORT}`;
