/**
 * End-to-end flow checks against a real MongoDB. Run with `npm run test:db`.
 * Uses its own throwaway database (MONGO_URI_TEST, default
 * mongodb://127.0.0.1:27017/clf-flows-test) and drops it afterwards, so it
 * never touches the development database.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'http';
import mongoose from 'mongoose';
import { Jimp } from 'jimp';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

const TEST_URI = process.env.MONGO_URI_TEST || 'mongodb://127.0.0.1:27017/clf-flows-test';
assert.ok(/test/i.test(TEST_URI), 'Refusing to run: MONGO_URI_TEST must name a test database');

process.env.JWT_ACCESS_SECRET ||= 'test-access-secret';
process.env.JWT_REFRESH_SECRET ||= 'test-refresh-secret';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.NODE_ENV = 'test';
delete process.env.ALLOWED_EMAIL_DOMAINS;
// Uploaded test photos go to a temp folder, never backend/uploads.
const uploadsDir = mkdtempSync(path.join(tmpdir(), 'clf-test-uploads-'));
process.env.UPLOADS_DIR = uploadsDir;
// Many accounts sign in from one IP here; the real limit is tested in http.test.ts.
process.env.AUTH_RATE_LIMIT = '1000';

let server: Server;
let base = '';

// Loaded after the env is set, from the same module instances the app uses.
let User: typeof import('../src/models/User.model').default;
let Item: typeof import('../src/models/Item.model').default;
let issueAuthToken: typeof import('../src/services/authToken.service').issueAuthToken;
let runExpirySweep: typeof import('../src/services/expiry.service').runExpirySweep;

type Session = { accessToken: string; refreshToken: string; user: { id: string; emailVerified: boolean } };

const call = async (
  method: string,
  path: string,
  { token, body, form }: { token?: string; body?: unknown; form?: FormData } = {}
) => {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : {} };
};

const register = async (name: string, { verified = true } = {}): Promise<Session> => {
  const email = `${name.toLowerCase()}@test.local`;
  const { status, data } = await call('POST', '/auth/register', {
    body: { name, email, password: 'password123', confirmPassword: 'password123' },
  });
  assert.equal(status, 201, JSON.stringify(data));
  if (verified) await User.updateOne({ email }, { $set: { emailVerified: true } });
  return data;
};

const itemBody = (type: 'LOST' | 'FOUND', title: string, extra: Record<string, unknown> = {}) => ({
  type,
  title,
  description: `${title} - black laptop charger with a frayed cable`,
  category: 'Electronics',
  location: 'Labs',
  itemDate: '2026-11-01',
  contactInfo: '98765 43210',
  ...extra,
});

/** A small PNG: a horizontal gradient, optionally with a block painted on. */
const makePng = async (variant: 'a' | 'a-similar' | 'b') => {
  const image = new Jimp({ width: 64, height: 48, color: 0xffffffff });
  for (let x = 0; x < 64; x += 1) {
    for (let y = 0; y < 48; y += 1) {
      const shade = variant === 'b' ? 255 - x * 4 : x * 4;
      const tweak = variant === 'a-similar' && x > 60 && y > 44 ? 40 : 0;
      const value = Math.min(255, shade + tweak);
      image.setPixelColor(((value << 24) | (value << 16) | (value << 8) | 0xff) >>> 0, x, y);
    }
  }
  return image.getBuffer('image/png');
};

const itemForm = async (fields: Record<string, unknown>, photos: Buffer[]) => {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, String(value));
  photos.forEach((photo, index) => form.append('images', new Blob([new Uint8Array(photo)], { type: 'image/png' }), `photo-${index}.png`));
  return form;
};

let alice: Session; // reports lost things
let bob: Session; // finds things
let carol: Session; // claims things
let guard: Session;

before(async () => {
  await mongoose.connect(TEST_URI);
  await mongoose.connection.dropDatabase();
  const { default: app } = await import('../src/app');
  User = (await import('../src/models/User.model')).default;
  Item = (await import('../src/models/Item.model')).default;
  issueAuthToken = (await import('../src/services/authToken.service')).issueAuthToken;
  runExpirySweep = (await import('../src/services/expiry.service')).runExpirySweep;
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve());
  });
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/api`;

  alice = await register('Alice');
  bob = await register('Bob');
  carol = await register('Carol');
  guard = await register('Guard');
  await User.updateOne({ email: 'guard@test.local' }, { $set: { role: 'ADMIN' } });
});

after(async () => {
  server.closeAllConnections();
  server.close();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  rmSync(uploadsDir, { recursive: true, force: true });
});

// --- existing flows -----------------------------------------------------------

test('matching works in both directions', async () => {
  const found = await call('POST', '/items', { token: bob.accessToken, body: itemBody('FOUND', 'HP laptop charger') });
  assert.equal(found.status, 201);
  const lost = await call('POST', '/items', { token: alice.accessToken, body: itemBody('LOST', 'Black HP charger') });
  assert.equal(lost.status, 201);
  assert.equal(lost.data.matchAlertsCreated, 1);

  const alerts = await call('GET', '/notifications', { token: alice.accessToken });
  const match = alerts.data.notifications.find((entry: { type: string }) => entry.type === 'MATCH_FOUND');
  assert.equal(match.sourceItem._id, found.data.item._id);
  assert.equal(match.link, `/items/${found.data.item._id}`);
});

test('synonyms match reports that share no words', async () => {
  const found = await call('POST', '/items', {
    token: bob.accessToken,
    body: itemBody('FOUND', 'White earbuds case', { category: 'Accessories', location: 'Canteen', description: 'Small white case found on a table' }),
  });
  const lost = await call('POST', '/items', {
    token: alice.accessToken,
    body: itemBody('LOST', 'My AirPods', { category: 'Accessories', location: 'Library', itemDate: '2026-09-01', description: 'Left them somewhere on campus' }),
  });
  assert.equal(found.status, 201);
  assert.equal(lost.data.matchAlertsCreated, 1);
});

test('similar photos match reports with different words', async () => {
  const photoA = await makePng('a');
  const photoSimilar = await makePng('a-similar');
  const found = await call('POST', '/items', {
    token: bob.accessToken,
    form: await itemForm(itemBody('FOUND', 'Striped thing', { category: 'Other', location: 'Hostel', itemDate: '2026-01-01', description: 'Picked this up near the gate' }), [photoA]),
  });
  assert.equal(found.status, 201, JSON.stringify(found.data));
  const lost = await call('POST', '/items', {
    token: alice.accessToken,
    form: await itemForm(itemBody('LOST', 'Gradient poster', { category: 'Other', location: 'Auditorium', itemDate: '2026-10-30', description: 'Rolled print, quite precious to me' }), [photoSimilar]),
  });
  assert.equal(lost.data.matchAlertsCreated, 1);

  const unrelated = await call('POST', '/items', {
    token: carol.accessToken,
    form: await itemForm(itemBody('LOST', 'Reverse poster', { category: 'Other', location: 'Parking', itemDate: '2026-10-30', description: 'Completely different print' }), [await makePng('b')]),
  });
  assert.equal(unrelated.data.matchAlertsCreated, 0);
});

test('clients cannot set item status through create or edit', async () => {
  const created = await call('POST', '/items', {
    token: bob.accessToken,
    body: itemBody('FOUND', 'Blue calculator', { category: 'Stationery', status: 'RETURNED' }),
  });
  assert.equal(created.data.item.status, 'OPEN');

  const edited = await call('PATCH', `/items/${created.data.item._id}`, {
    token: bob.accessToken,
    body: { status: 'CLAIMED' },
  });
  assert.equal(edited.status, 200);
  assert.equal(edited.data.item.status, 'OPEN');
});

test('two concurrent accepts on one item cannot both win', async () => {
  const item = await call('POST', '/items', {
    token: bob.accessToken,
    body: itemBody('FOUND', 'Silver house keys', { category: 'Keys' }),
  });
  const id = item.data.item._id;
  const first = await call('POST', '/claims', { token: alice.accessToken, body: { itemId: id, studentName: 'Alice', contactNumber: '1' } });
  const second = await call('POST', '/claims', { token: carol.accessToken, body: { itemId: id, studentName: 'Carol', contactNumber: '2' } });

  const results = await Promise.all([
    call('PATCH', `/claims/${first.data.claim._id}/accept`, { token: bob.accessToken }),
    call('PATCH', `/claims/${second.data.claim._id}/accept`, { token: bob.accessToken }),
  ]);
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 400]);
});

test('deleting an item closes claims and removes its alerts', async () => {
  const found = await call('POST', '/items', { token: bob.accessToken, body: itemBody('FOUND', 'Grey Dell charger') });
  const id = found.data.item._id;
  const claim = await call('POST', '/claims', { token: carol.accessToken, body: { itemId: id, studentName: 'Carol', contactNumber: '3' } });

  assert.equal((await call('DELETE', `/items/${id}`, { token: bob.accessToken })).status, 200);

  const myClaims = await call('GET', '/claims/my', { token: carol.accessToken });
  const closed = myClaims.data.claims.find((entry: { _id: string }) => entry._id === claim.data.claim._id);
  assert.equal(closed.status, 'REJECTED');
  assert.equal(closed.item, null);

  const alerts = await call('GET', '/notifications', { token: bob.accessToken });
  assert.ok(alerts.data.notifications.every((entry: { sourceItem: unknown }) => entry.sourceItem !== null));
});

test('uploads must really be images, and are capped at 4', async () => {
  const fake = new FormData();
  for (const [key, value] of Object.entries(itemBody('FOUND', 'Water bottle', { category: 'Other' }))) fake.append(key, String(value));
  fake.append('images', new Blob(['<html><script>alert(1)</script></html>'], { type: 'image/png' }), 'evil.html');
  assert.equal((await call('POST', '/items', { token: bob.accessToken, form: fake })).status, 400);

  const png = await makePng('a');
  const tooMany = await call('POST', '/items', { token: bob.accessToken, form: await itemForm(itemBody('FOUND', 'Five photos'), [png, png, png, png, png]) });
  assert.equal(tooMany.status, 400);
});

test('reports keep up to four photos and can drop some on edit', async () => {
  const png = await makePng('a');
  const created = await call('POST', '/items', { token: bob.accessToken, form: await itemForm(itemBody('FOUND', 'Two photo bag', { category: 'Bags' }), [png, png]) });
  assert.equal(created.data.item.images.length, 2);
  assert.equal(created.data.item.image.url, created.data.item.images[0].url);

  const form = new FormData();
  form.append('removeImageIds', JSON.stringify([created.data.item.images[0].publicId]));
  const edited = await call('PATCH', `/items/${created.data.item._id}`, { token: bob.accessToken, form });
  assert.equal(edited.status, 200);
  assert.equal(edited.data.item.images.length, 1);
  assert.equal(edited.data.item.images[0].publicId, created.data.item.images[1].publicId);
});

test('logout revokes access and refresh tokens', async () => {
  const dave = await register('Dave');
  assert.equal((await call('GET', '/auth/me', { token: dave.accessToken })).status, 200);
  await call('POST', '/auth/logout', { body: { refreshToken: dave.refreshToken } });
  assert.equal((await call('GET', '/auth/me', { token: dave.accessToken })).status, 401);
  assert.equal((await call('POST', '/auth/refresh', { body: { refreshToken: dave.refreshToken } })).status, 401);
});

// --- email verification & password reset --------------------------------------

test('unverified accounts can browse but not post until they verify', async () => {
  const erin = await register('Erin', { verified: false });
  assert.equal(erin.user.emailVerified, false);
  const blocked = await call('POST', '/items', { token: erin.accessToken, body: itemBody('LOST', 'Erin wallet', { category: 'Wallets' }) });
  assert.equal(blocked.status, 403);
  assert.equal((await call('GET', '/items')).status, 200);

  assert.equal((await call('POST', '/auth/verify-email', { body: { token: 'f'.repeat(64) } })).status, 400);
  const token = await issueAuthToken(erin.user.id, 'VERIFY_EMAIL', 60_000);
  const verified = await call('POST', '/auth/verify-email', { body: { token } });
  assert.equal(verified.status, 200);
  assert.equal(verified.data.user.emailVerified, true);
  // Single use.
  assert.equal((await call('POST', '/auth/verify-email', { body: { token } })).status, 400);

  const allowed = await call('POST', '/items', { token: erin.accessToken, body: itemBody('LOST', 'Erin wallet', { category: 'Wallets' }) });
  assert.equal(allowed.status, 201);
});

test('sign-up can be limited to campus email domains', async () => {
  process.env.ALLOWED_EMAIL_DOMAINS = 'campus.test';
  try {
    const outsider = await call('POST', '/auth/register', {
      body: { name: 'Out', email: 'out@gmail.com', password: 'password123', confirmPassword: 'password123' },
    });
    assert.equal(outsider.status, 400);
    assert.match(outsider.data.message, /@campus\.test/);
  } finally {
    delete process.env.ALLOWED_EMAIL_DOMAINS;
// Uploaded test photos go to a temp folder, never backend/uploads.
const uploadsDir = mkdtempSync(path.join(tmpdir(), 'clf-test-uploads-'));
process.env.UPLOADS_DIR = uploadsDir;
// Many accounts sign in from one IP here; the real limit is tested in http.test.ts.
process.env.AUTH_RATE_LIMIT = '1000';
  }
});

test('password reset sets a new password and signs out old sessions', async () => {
  const frank = await register('Frank');
  const forgot = await call('POST', '/auth/forgot-password', { body: { email: 'frank@test.local' } });
  const unknown = await call('POST', '/auth/forgot-password', { body: { email: 'nobody@test.local' } });
  assert.equal(forgot.status, 200);
  assert.deepEqual(forgot.data, unknown.data);

  const token = await issueAuthToken(frank.user.id, 'RESET_PASSWORD', 60_000);
  assert.equal((await call('POST', '/auth/reset-password', { body: { token, password: 'short', confirmPassword: 'short' } })).status, 400);
  const reset = await call('POST', '/auth/reset-password', { body: { token, password: 'newpassword1', confirmPassword: 'newpassword1' } });
  assert.equal(reset.status, 200);

  assert.equal((await call('GET', '/auth/me', { token: frank.accessToken })).status, 401);
  assert.equal((await call('POST', '/auth/login', { body: { email: 'frank@test.local', password: 'password123' } })).status, 401);
  assert.equal((await call('POST', '/auth/login', { body: { email: 'frank@test.local', password: 'newpassword1' } })).status, 200);
});

// --- ownership questions, claim alerts, handover --------------------------------

test('ownership question: claimants must answer, only the reporter sees the secret', async () => {
  const noAnswer = await call('POST', '/items', {
    token: bob.accessToken,
    body: itemBody('FOUND', 'Black umbrella', { category: 'Accessories', verificationQuestion: 'What is printed on the handle?' }),
  });
  assert.equal(noAnswer.status, 400);

  const item = await call('POST', '/items', {
    token: bob.accessToken,
    body: itemBody('FOUND', 'Black umbrella', { category: 'Accessories', verificationQuestion: 'What is printed on the handle?', verificationSecret: 'A yellow duck' }),
  });
  const id = item.data.item._id;

  const publicView = await call('GET', `/items/${id}`, { token: carol.accessToken });
  assert.equal(publicView.data.item.verificationQuestion, 'What is printed on the handle?');
  assert.equal(publicView.data.item.verificationSecret, undefined);
  assert.equal((await call('GET', `/items/${id}`, { token: bob.accessToken })).data.item.verificationSecret, 'A yellow duck');

  const missing = await call('POST', '/claims', { token: carol.accessToken, body: { itemId: id, studentName: 'Carol', contactNumber: '5' } });
  assert.equal(missing.status, 400);
  const claim = await call('POST', '/claims', {
    token: carol.accessToken,
    body: { itemId: id, studentName: 'Carol', contactNumber: '5', verificationAnswer: 'a duck' },
  });
  assert.equal(claim.status, 201);

  const claims = await call('GET', `/claims/item/${id}`, { token: bob.accessToken });
  assert.equal(claims.data.claims[0].verificationAnswer, 'a duck');
});

test('claim events alert both sides and the pickup code completes the handover', async () => {
  const item = await call('POST', '/items', { token: bob.accessToken, body: itemBody('FOUND', 'Red water bottle', { category: 'Other' }) });
  const id = item.data.item._id;
  const claim = await call('POST', '/claims', { token: carol.accessToken, body: { itemId: id, studentName: 'Carol', contactNumber: '6' } });

  const bobAlerts = await call('GET', '/notifications', { token: bob.accessToken });
  const received = bobAlerts.data.notifications.find((entry: { type: string; link: string }) => entry.type === 'CLAIM_RECEIVED' && entry.link === `/items/${id}/manage`);
  assert.ok(received, 'reporter is alerted about the claim');

  const accepted = await call('PATCH', `/claims/${claim.data.claim._id}/accept`, { token: bob.accessToken });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.data.claim.pickupCode, undefined, 'the reporter never sees the code');

  const mine = await call('GET', '/claims/my', { token: carol.accessToken });
  const myClaim = mine.data.claims.find((entry: { _id: string }) => entry._id === claim.data.claim._id);
  assert.match(myClaim.pickupCode, /^[A-Z2-9]{6}$/);
  const carolAlerts = await call('GET', '/notifications', { token: carol.accessToken });
  assert.ok(carolAlerts.data.notifications.some((entry: { type: string }) => entry.type === 'CLAIM_ACCEPTED'));

  const wrong = await call('POST', `/claims/${claim.data.claim._id}/complete`, { token: bob.accessToken, body: { pickupCode: 'AAAAAA' } });
  assert.equal(wrong.status, 400);
  const done = await call('POST', `/claims/${claim.data.claim._id}/complete`, { token: bob.accessToken, body: { pickupCode: myClaim.pickupCode.toLowerCase() } });
  assert.equal(done.status, 200);
  assert.equal(done.data.item.status, 'RETURNED');
  assert.equal(done.data.item.returnedTo.name, 'Carol');
});

test('guard desk: receive an item, look up the pickup code, hand it over', async () => {
  const item = await call('POST', '/items', { token: bob.accessToken, body: itemBody('FOUND', 'Blue ID card holder', { category: 'ID Cards' }) });
  const id = item.data.item._id;
  const claim = await call('POST', '/claims', { token: alice.accessToken, body: { itemId: id, studentName: 'Alice', contactNumber: '7' } });
  await call('PATCH', `/claims/${claim.data.claim._id}/accept`, { token: bob.accessToken });

  assert.equal((await call('PATCH', `/admin/items/${id}/desk`, { token: bob.accessToken })).status, 403);
  const desk = await call('PATCH', `/admin/items/${id}/desk`, { token: guard.accessToken });
  assert.equal(desk.status, 200);
  assert.equal(desk.data.item.custody, 'AT_DESK');
  const aliceAlerts = await call('GET', '/notifications', { token: alice.accessToken });
  assert.ok(aliceAlerts.data.notifications.some((entry: { type: string }) => entry.type === 'ITEM_AT_DESK'));

  const code = (await call('GET', '/claims/my', { token: alice.accessToken })).data.claims.find((entry: { _id: string }) => entry._id === claim.data.claim._id).pickupCode;
  assert.equal((await call('GET', '/admin/pickup/ZZZZZZ', { token: guard.accessToken })).status, 404);
  const lookup = await call('GET', `/admin/pickup/${code}`, { token: guard.accessToken });
  assert.equal(lookup.status, 200);
  assert.equal(lookup.data.claim.item.title, 'Blue ID card holder');

  const complete = await call('POST', `/admin/pickup/${code}/complete`, { token: guard.accessToken });
  assert.equal(complete.status, 200);
  assert.equal(complete.data.item.status, 'RETURNED');
  // A used code can't be used again.
  assert.equal((await call('GET', `/admin/pickup/${code}`, { token: guard.accessToken })).status, 404);

  const audit = await call('GET', '/admin/audit', { token: guard.accessToken });
  const actions = audit.data.entries.map((entry: { action: string }) => entry.action);
  assert.ok(actions.includes('ITEM_AT_DESK'));
  assert.ok(actions.includes('HANDOVER_COMPLETED'));
  assert.ok(actions.includes('CLAIM_ACCEPTED'));
});

test('claim conversations are private and alert without spamming', async () => {
  const item = await call('POST', '/items', { token: bob.accessToken, body: itemBody('FOUND', 'Green notebook', { category: 'Books' }) });
  const claim = await call('POST', '/claims', { token: carol.accessToken, body: { itemId: item.data.item._id, studentName: 'Carol', contactNumber: '8' } });
  const claimId = claim.data.claim._id;

  assert.equal((await call('POST', `/claims/${claimId}/messages`, { token: carol.accessToken, body: { body: '  ' } })).status, 400);
  assert.equal((await call('POST', `/claims/${claimId}/messages`, { token: carol.accessToken, body: { body: 'It has my name on page 1' } })).status, 201);
  assert.equal((await call('POST', `/claims/${claimId}/messages`, { token: carol.accessToken, body: { body: 'Also a coffee stain' } })).status, 201);
  assert.equal((await call('GET', `/claims/${claimId}/messages`, { token: alice.accessToken })).status, 403);

  const thread = await call('GET', `/claims/${claimId}/messages`, { token: bob.accessToken });
  assert.equal(thread.data.messages.length, 2);
  assert.equal(thread.data.messages[0].sender.name, 'Carol');

  const alerts = await call('GET', '/notifications', { token: bob.accessToken });
  const messageAlerts = alerts.data.notifications.filter(
    (entry: { type: string; claim?: string }) => entry.type === 'MESSAGE_RECEIVED' && entry.claim === claimId
  );
  assert.equal(messageAlerts.length, 1);

  assert.equal((await call('POST', `/claims/${claimId}/messages`, { token: bob.accessToken, body: { body: 'Sounds right, see you at 5' } })).status, 201);
  const guardRead = await call('GET', `/claims/${claimId}/messages`, { token: guard.accessToken });
  assert.equal(guardRead.data.messages.length, 3);
  assert.equal((await call('POST', `/claims/${claimId}/messages`, { token: guard.accessToken, body: { body: 'hi' } })).status, 403);
});

// --- expiry, disposal, analytics, live alerts ----------------------------------

test('stale reports get a reminder, then are archived, then can be donated', async () => {
  const item = await call('POST', '/items', { token: bob.accessToken, body: itemBody('FOUND', 'Old grey scarf', { category: 'Clothing' }) });
  const id = item.data.item._id;
  const day = 86_400_000;

  await Item.updateOne({ _id: id }, { $set: { lastActiveAt: new Date(Date.now() - 55 * day) } });
  const first = await runExpirySweep();
  assert.ok(first.reminded >= 1);
  assert.equal((await Item.findById(id))!.status, 'OPEN');

  const renewed = await call('PATCH', `/items/${id}/renew`, { token: bob.accessToken });
  assert.equal(renewed.status, 200);
  assert.equal((await Item.findById(id))!.expiryReminderSentAt, undefined);

  await Item.updateOne({ _id: id }, { $set: { lastActiveAt: new Date(Date.now() - 61 * day) } });
  await runExpirySweep();
  assert.equal((await Item.findById(id))!.status, 'ARCHIVED');
  const alerts = await call('GET', '/notifications', { token: bob.accessToken });
  assert.ok(alerts.data.notifications.some((entry: { type: string }) => entry.type === 'REPORT_ARCHIVED'));

  const unclaimed = await call('GET', '/items?status=ARCHIVED&type=FOUND', { token: guard.accessToken });
  assert.ok(unclaimed.data.items.some((entry: { _id: string }) => entry._id === id));
  assert.equal((await call('PATCH', `/admin/items/${id}/dispose`, { token: guard.accessToken, body: { outcome: 'BURNED' } })).status, 400);
  const donated = await call('PATCH', `/admin/items/${id}/dispose`, { token: guard.accessToken, body: { outcome: 'DONATED', note: 'Lost & found charity box' } });
  assert.equal(donated.status, 200);
  assert.equal(donated.data.item.disposal.outcome, 'DONATED');
});

test('analytics summarise returns, hot spots and weekly volume', async () => {
  const analytics = await call('GET', '/admin/analytics', { token: guard.accessToken });
  assert.equal(analytics.status, 200);
  assert.ok(analytics.data.total > 0);
  assert.ok(analytics.data.returned >= 2);
  assert.equal(typeof analytics.data.medianDaysToReturn, 'number');
  assert.equal(analytics.data.weekly.length, 8);
  assert.ok(analytics.data.hotSpots[0].count >= 1);
  assert.equal((await call('GET', '/admin/analytics', { token: bob.accessToken })).status, 403);
});

test('alerts are pushed live over the notification stream', async () => {
  const controller = new AbortController();
  const res = await fetch(`${base}/notifications/stream`, {
    headers: { Authorization: `Bearer ${bob.accessToken}` },
    signal: controller.signal,
  });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /text\/event-stream/);

  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let received = '';
  const waitFor = async (pattern: RegExp) => {
    const deadline = Date.now() + 5000;
    while (!pattern.test(received) && Date.now() < deadline) {
      const { value, done } = await reader.read();
      if (done) break;
      received += decoder.decode(value);
    }
    return pattern.test(received);
  };

  assert.ok(await waitFor(/event: ready/));
  const item = await call('POST', '/items', { token: bob.accessToken, body: itemBody('FOUND', 'Live alert lamp', { category: 'Other' }) });
  await call('POST', '/claims', { token: carol.accessToken, body: { itemId: item.data.item._id, studentName: 'Carol', contactNumber: '9' } });
  assert.ok(await waitFor(/event: notification[\s\S]*CLAIM_RECEIVED/));
  controller.abort();
});

// --- account settings, abuse controls, guard management, push ------------------

const login = async (email: string, password = 'password123') =>
  call('POST', '/auth/login', { body: { email, password } });

test('profile edit and password change keep this device signed in', async () => {
  const gina = await register('Gina');
  assert.equal((await call('PATCH', '/auth/me', { token: gina.accessToken, body: { name: 'G' } })).status, 400);
  const renamed = await call('PATCH', '/auth/me', { token: gina.accessToken, body: { name: 'Gina Patil' } });
  assert.equal(renamed.data.user.name, 'Gina Patil');

  const wrong = await call('POST', '/auth/change-password', { token: gina.accessToken, body: { currentPassword: 'nope', password: 'brandnew123', confirmPassword: 'brandnew123' } });
  assert.equal(wrong.status, 400);
  const changed = await call('POST', '/auth/change-password', { token: gina.accessToken, body: { currentPassword: 'password123', password: 'brandnew123', confirmPassword: 'brandnew123' } });
  assert.equal(changed.status, 200);
  // Old session is out, the new tokens from the response work.
  assert.equal((await call('GET', '/auth/me', { token: gina.accessToken })).status, 401);
  assert.equal((await call('GET', '/auth/me', { token: changed.data.accessToken })).status, 200);
  assert.equal((await login('gina@test.local', 'brandnew123')).status, 200);
});

test('alert preferences can switch email and push off per type', async () => {
  const prefs = await call('GET', '/auth/me/preferences', { token: alice.accessToken });
  const claimAccepted = prefs.data.preferences.find((entry: { type: string }) => entry.type === 'CLAIM_ACCEPTED');
  assert.equal(claimAccepted.email, true);
  assert.equal(claimAccepted.push, true);

  const updated = await call('PATCH', '/auth/me/preferences', {
    token: alice.accessToken,
    body: { email: { CLAIM_ACCEPTED: false, NOT_A_TYPE: false }, push: { MESSAGE_RECEIVED: false } },
  });
  const byType = Object.fromEntries(updated.data.preferences.map((entry: { type: string }) => [entry.type, entry]));
  assert.equal(byType.CLAIM_ACCEPTED.email, false);
  assert.equal(byType.MESSAGE_RECEIVED.push, false);
  assert.equal(byType.MATCH_FOUND.email, true);
});

test('students are limited in how many claims they can have open', async () => {
  process.env.MAX_PENDING_CLAIMS = '2';
  try {
    const hank = await register('Hank');
    const ids = [];
    for (const title of ['Limit test pen one', 'Limit test pen two', 'Limit test pen three']) {
      ids.push((await call('POST', '/items', { token: bob.accessToken, body: itemBody('FOUND', title, { category: 'Stationery' }) })).data.item._id);
    }
    assert.equal((await call('POST', '/claims', { token: hank.accessToken, body: { itemId: ids[0], studentName: 'Hank', contactNumber: '1' } })).status, 201);
    assert.equal((await call('POST', '/claims', { token: hank.accessToken, body: { itemId: ids[1], studentName: 'Hank', contactNumber: '1' } })).status, 201);
    const third = await call('POST', '/claims', { token: hank.accessToken, body: { itemId: ids[2], studentName: 'Hank', contactNumber: '1' } });
    assert.equal(third.status, 429);
    assert.match(third.data.message, /at most 2 pending claims/);
  } finally {
    delete process.env.MAX_PENDING_CLAIMS;
  }
});

test('guards can review history, suspend and reinstate students', async () => {
  const ivy = await register('Ivy');
  const item = await call('POST', '/items', { token: bob.accessToken, body: itemBody('FOUND', 'Suspicious claim target', { category: 'Wallets' }) });
  await call('POST', '/claims', { token: ivy.accessToken, body: { itemId: item.data.item._id, studentName: 'Ivy', contactNumber: '1' } });

  assert.equal((await call('GET', '/admin/users', { token: ivy.accessToken })).status, 403);
  const found = await call('GET', '/admin/users?search=ivy@', { token: guard.accessToken });
  assert.equal(found.data.users.length, 1);
  assert.equal(found.data.users[0].claims, 1);
  const history = await call('GET', `/admin/users/${ivy.user.id}`, { token: guard.accessToken });
  assert.equal(history.data.claims[0].item.title, 'Suspicious claim target');

  const guardId = (await call('GET', '/auth/me', { token: guard.accessToken })).data.user.id;
  assert.equal((await call('PATCH', `/admin/users/${guardId}/suspend`, { token: guard.accessToken, body: { suspended: true } })).status, 400);

  const suspended = await call('PATCH', `/admin/users/${ivy.user.id}/suspend`, { token: guard.accessToken, body: { suspended: true, reason: 'Fake claims' } });
  assert.equal(suspended.status, 200);
  assert.equal((await call('GET', '/auth/me', { token: ivy.accessToken })).status, 401);
  const blocked = await login('ivy@test.local');
  assert.equal(blocked.status, 403);
  assert.match(blocked.data.message, /Fake claims/);
  const claims = await call('GET', `/claims/item/${item.data.item._id}`, { token: bob.accessToken });
  assert.equal(claims.data.claims[0].status, 'WITHDRAWN');

  await call('PATCH', `/admin/users/${ivy.user.id}/suspend`, { token: guard.accessToken, body: { suspended: false } });
  assert.equal((await login('ivy@test.local')).status, 200);

  const audit = await call('GET', '/admin/audit', { token: guard.accessToken });
  const actions = audit.data.entries.map((entry: { action: string }) => entry.action);
  assert.ok(actions.includes('USER_SUSPENDED'));
  assert.ok(actions.includes('USER_REINSTATED'));
});

test('guards can promote students to guards (but not change themselves)', async () => {
  const jay = await register('Jay');
  const guardId = (await call('GET', '/auth/me', { token: guard.accessToken })).data.user.id;
  assert.equal((await call('PATCH', `/admin/users/${guardId}/role`, { token: guard.accessToken, body: { role: 'USER' } })).status, 400);
  assert.equal((await call('PATCH', `/admin/users/${jay.user.id}/role`, { token: guard.accessToken, body: { role: 'KING' } })).status, 400);

  const promoted = await call('PATCH', `/admin/users/${jay.user.id}/role`, { token: guard.accessToken, body: { role: 'ADMIN' } });
  assert.equal(promoted.data.user.role, 'ADMIN');
  const relogin = await login('jay@test.local');
  assert.equal(relogin.data.user.role, 'ADMIN');
  assert.equal((await call('GET', '/admin/stats', { token: relogin.data.accessToken })).status, 200);
});

test('push subscriptions are stored per device', async () => {
  const key = await call('GET', '/notifications/push/key', { token: carol.accessToken });
  assert.equal(key.status, 200);
  assert.ok('publicKey' in key.data);
  assert.equal((await call('POST', '/notifications/push/subscribe', { token: carol.accessToken, body: { endpoint: 'not-a-url' } })).status, 400);
  const subscription = { endpoint: 'https://push.example.test/abc', keys: { p256dh: 'p'.repeat(20), auth: 'a'.repeat(10) } };
  assert.equal((await call('POST', '/notifications/push/subscribe', { token: carol.accessToken, body: subscription })).status, 201);
  assert.equal((await call('POST', '/notifications/push/unsubscribe', { token: carol.accessToken, body: { endpoint: subscription.endpoint } })).status, 200);
});

test('students can export and permanently delete their account', async () => {
  const kim = await register('Kim');
  const report = await call('POST', '/items', { token: kim.accessToken, body: itemBody('LOST', 'Kim lost umbrella', { category: 'Accessories' }) });
  const target = await call('POST', '/items', { token: bob.accessToken, body: itemBody('FOUND', 'Kim claim target', { category: 'Keys' }) });
  await call('POST', '/claims', { token: kim.accessToken, body: { itemId: target.data.item._id, studentName: 'Kim Real Name', contactNumber: '555', rollNumber: 'R77' } });

  const exported = await call('GET', '/auth/me/export', { token: kim.accessToken });
  assert.equal(exported.data.account.email, 'kim@test.local');
  assert.equal(exported.data.reports.length, 1);
  assert.equal(exported.data.claims.length, 1);

  assert.equal((await call('DELETE', '/auth/me', { token: kim.accessToken, body: { password: 'wrong' } })).status, 400);
  assert.equal((await call('DELETE', '/auth/me', { token: kim.accessToken, body: { password: 'password123' } })).status, 200);

  assert.equal((await login('kim@test.local')).status, 401);
  assert.equal((await call('GET', `/items/${report.data.item._id}`)).status, 404);
  const claims = await call('GET', `/claims/item/${target.data.item._id}`, { token: bob.accessToken });
  assert.equal(claims.data.claims[0].studentName, 'Deleted account');
  assert.equal(claims.data.claims[0].rollNumber, undefined);
  assert.equal(claims.data.claims[0].status, 'WITHDRAWN');
});

// --- map summary and chat assistant ----------------------------------------------

test('map summary counts reports per location', async () => {
  const summary = await call('GET', '/items/map-summary?status=ALL');
  assert.equal(summary.status, 200);
  const labs = summary.data.locations.find((entry: { location: string }) => entry.location === 'Labs');
  assert.ok(labs.total >= 1);
  assert.equal(labs.total, labs.lost + labs.found);
  assert.equal((await call('GET', '/items/map-summary?status=NOPE')).status, 400);
});

test('chat assistant understands a description and suggests matches', async () => {
  await call('POST', '/items', {
    token: bob.accessToken,
    body: itemBody('FOUND', 'Grey Casio calculator', { category: 'Electronics', location: 'Library', description: 'Grey Casio scientific calculator left on a desk' }),
  });
  const first = await call('POST', '/assistant/message', { body: { text: 'I lost my grey casio calculator' } });
  assert.equal(first.status, 200);
  assert.equal(first.data.draft.type, 'LOST');
  assert.equal(first.data.draft.category, 'Electronics');
  assert.ok(first.data.missing.includes('location'));
  assert.ok(first.data.matches.some((item: { title: string }) => item.title === 'Grey Casio calculator'));

  const second = await call('POST', '/assistant/message', { body: { text: 'in the library yesterday', draft: first.data.draft } });
  assert.equal(second.data.draft.location, 'Library');
  assert.deepEqual(second.data.missing, []);
  assert.equal((await call('POST', '/assistant/message', { body: { text: '' } })).status, 400);
});
