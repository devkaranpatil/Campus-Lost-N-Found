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
