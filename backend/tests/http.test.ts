import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'http';

// These requests are all rejected before any database access, so the
// suite runs without MongoDB.
process.env.JWT_ACCESS_SECRET ||= 'test-access-secret';
process.env.JWT_REFRESH_SECRET ||= 'test-refresh-secret';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.NODE_ENV = 'test';

let server: Server;
let base = '';

before(async () => {
  const { default: app } = await import('../src/app');
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve());
  });
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/api`;
});

after(() => {
  server.closeAllConnections();
  server.close();
});

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

test('health check responds', async () => {
  const res = await fetch(`${base}/health`);
  assert.equal(res.status, 200);
});

test('protected routes reject missing and bad tokens', async () => {
  assert.equal((await fetch(`${base}/claims/my`)).status, 401);
  const bad = await fetch(`${base}/admin/stats`, { headers: { Authorization: 'Bearer junk' } });
  assert.equal(bad.status, 401);
});

test('state-changing requests from unknown origins are blocked', async () => {
  const res = await post('/auth/login', {}, { Origin: 'http://evil.example' });
  assert.equal(res.status, 403);
});

test('login is rate limited per IP', async () => {
  const statuses: number[] = [];
  for (let attempt = 0; attempt < 21; attempt += 1) {
    // Invalid body: rejected with 400 by validation, never reaches MongoDB.
    statuses.push((await post('/auth/login', { email: 'not-an-email' })).status);
  }
  assert.equal(statuses[0], 400);
  assert.equal(statuses[19], 400);
  assert.equal(statuses[20], 429);
});

test('logout with no or bad token still succeeds', async () => {
  assert.equal((await post('/auth/logout', {})).status, 200);
  assert.equal((await post('/auth/logout', { refreshToken: 'forged' })).status, 200);
});

test('unknown routes return 404', async () => {
  assert.equal((await fetch(`${base}/nope`)).status, 404);
});
