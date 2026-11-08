import { test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import Item from '../src/models/Item.model';
import { validateItemInput } from '../src/validators/item.validator';
import { validateClaimInput } from '../src/validators/claim.validator';
import { matchScore, MATCH_THRESHOLD } from '../src/services/matching.service';
import { detectImageExtension } from '../src/services/imageStorage.service';
import { isOwnerOrAdmin, refId } from '../src/utils/permissions';
import { serializeItem } from '../src/controllers/item.controller';
import { tokenMatchesUser } from '../src/utils/generateToken';
import { normalizeToken, tokensFor } from '../src/services/matching.service';
import { hammingDistance } from '../src/services/imageStorage.service';
import { generatePickupCode } from '../src/controllers/claim.controller';
import { isAllowedEmailDomain } from '../src/validators/auth.validator';
import { parseDate, parseLocation, parseType, updateDraft, missingFields } from '../src/services/assistant.service';

const validItemBody = {
  title: 'Blue water bottle',
  description: 'Steel bottle with a sticker on it',
  type: 'LOST',
  category: 'Accessories',
  location: 'Library',
  itemDate: '2026-11-01',
  contactInfo: '98765 43210',
};

test('item validator never accepts a status from the client', () => {
  const created = validateItemInput({ ...validItemBody, status: 'RETURNED' });
  assert.equal(created.valid, true);
  assert.equal('status' in created.data, false);

  const updated = validateItemInput({ status: 'CLAIMED' }, { partial: true });
  assert.equal(updated.valid, true);
  assert.deepEqual(updated.data, {});
});

test('item validator reports missing required fields', () => {
  const { valid, errors } = validateItemInput({});
  assert.equal(valid, false);
  assert.ok(errors.includes('Title is required'));
  assert.ok(errors.includes('Date is required'));
});

test('claim validator requires name and contact number', () => {
  const { valid, errors } = validateClaimInput({ studentName: '  ', contactNumber: '' });
  assert.equal(valid, false);
  assert.deepEqual(errors, ['Your name is required', 'A contact number is required']);
});

test('matchScore separates related and unrelated reports', () => {
  const date = new Date('2026-11-01');
  const lost = { title: 'Black HP laptop charger', description: 'Left near the lab desks', location: 'Labs', itemDate: date } as const;
  const similar = { title: 'HP charger', description: 'Black laptop charger found on a desk', location: 'Labs', itemDate: date } as const;
  const unrelated = { title: 'Umbrella', description: 'Red folding umbrella by the gate', location: 'Parking', itemDate: new Date('2026-01-01') } as const;

  assert.ok(matchScore(lost, similar) >= MATCH_THRESHOLD);
  assert.ok(matchScore(lost, unrelated) < MATCH_THRESHOLD);
});

test('detectImageExtension trusts file content, not the filename', () => {
  assert.equal(detectImageExtension(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), '.jpg');
  assert.equal(
    detectImageExtension(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    '.png'
  );
  assert.equal(detectImageExtension(Buffer.from('GIF89a......')), '.gif');
  assert.equal(detectImageExtension(Buffer.from('RIFF\0\0\0\0WEBPVP8 ')), '.webp');
  assert.equal(detectImageExtension(Buffer.from('<html><script>alert(1)</script>')), null);
  assert.equal(detectImageExtension(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')), null);
});

test('isOwnerOrAdmin handles raw and populated refs', () => {
  const ownerId = new mongoose.Types.ObjectId();
  const owner = { _id: ownerId, role: 'USER' as const };
  const stranger = { _id: new mongoose.Types.ObjectId(), role: 'USER' as const };
  const admin = { _id: new mongoose.Types.ObjectId(), role: 'ADMIN' as const };

  assert.equal(refId({ _id: ownerId }), String(ownerId));
  assert.equal(isOwnerOrAdmin(ownerId, owner), true);
  assert.equal(isOwnerOrAdmin({ _id: ownerId }, owner), true);
  assert.equal(isOwnerOrAdmin(ownerId, stranger), false);
  assert.equal(isOwnerOrAdmin(ownerId, admin), true);
});

test('serializeItem hides private fields from everyone but owner and guards', () => {
  const ownerId = new mongoose.Types.ObjectId();
  const item = new Item({
    ...validItemBody,
    status: 'CLAIMED',
    reporter: ownerId,
    claimedBy: { studentName: 'Asha', rollNumber: 'R42', contactNumber: '12345', claimedDate: new Date() },
  });

  const anonymous = serializeItem(item);
  const stranger = serializeItem(item, { _id: new mongoose.Types.ObjectId(), role: 'USER' } as never);
  const owner = serializeItem(item, { _id: ownerId, role: 'USER' } as never);
  const guard = serializeItem(item, { _id: new mongoose.Types.ObjectId(), role: 'ADMIN' } as never);

  assert.equal(anonymous.claimedBy, undefined);
  assert.equal(stranger.claimedBy, undefined);
  assert.equal((owner.claimedBy as { studentName: string }).studentName, 'Asha');
  assert.equal((guard.claimedBy as { studentName: string }).studentName, 'Asha');
});

test('tokens are revoked once the user token version moves on', () => {
  assert.equal(tokenMatchesUser({ id: 'x', role: 'USER', ver: 0 }, { tokenVersion: 0 }), true);
  assert.equal(tokenMatchesUser({ id: 'x', role: 'USER', ver: 0 }, { tokenVersion: 1 }), false);
  // Tokens minted before tokenVersion existed have no `ver`.
  assert.equal(tokenMatchesUser({ id: 'x', role: 'USER' } as never, {}), true);
});

test('synonyms and plurals collapse to one canonical word', () => {
  assert.equal(normalizeToken('airpods'), 'earbuds');
  assert.equal(normalizeToken('earphones'), 'earbuds');
  assert.equal(normalizeToken('backpacks'), 'bag');
  assert.equal(normalizeToken('batteries'), 'battery');
  assert.ok(tokensFor('My iPhone 13').has('phone'));
});

test('hammingDistance counts differing bits', () => {
  assert.equal(hammingDistance('0000000000000000', '0000000000000000'), 0);
  assert.equal(hammingDistance('0000000000000000', 'ffffffffffffffff'), 64);
  assert.equal(hammingDistance('000000000000000f', '0000000000000000'), 4);
});

test('pickup codes are 6 unambiguous characters', () => {
  for (let index = 0; index < 50; index += 1) {
    assert.match(generatePickupCode(), /^[A-HJ-NP-Z2-9]{6}$/);
  }
});

test('email domain allowlist', () => {
  const previous = process.env.ALLOWED_EMAIL_DOMAINS;
  try {
    delete process.env.ALLOWED_EMAIL_DOMAINS;
    assert.equal(isAllowedEmailDomain('a@gmail.com'), true);
    process.env.ALLOWED_EMAIL_DOMAINS = 'pict.edu, @ms.pict.edu';
    assert.equal(isAllowedEmailDomain('a@PICT.edu'), true);
    assert.equal(isAllowedEmailDomain('a@ms.pict.edu'), true);
    assert.equal(isAllowedEmailDomain('a@gmail.com'), false);
  } finally {
    if (previous === undefined) delete process.env.ALLOWED_EMAIL_DOMAINS;
    else process.env.ALLOWED_EMAIL_DOMAINS = previous;
  }
});

test('assistant reads a typical lost description', () => {
  const now = new Date(2026, 10, 8, 12); // Sun 8 Nov 2026
  const draft = updateDraft({}, 'I lost my black boAt earbuds near the canteen yesterday', now);
  assert.equal(draft.type, 'LOST');
  assert.equal(draft.category, 'Electronics');
  assert.equal(draft.location, 'Canteen');
  assert.equal(draft.itemDate, '2026-11-07');
  assert.equal(draft.title, 'Black boAt earbuds');
  assert.deepEqual(missingFields(draft), []);
});

test('assistant reads found reports and fills gaps over several messages', () => {
  const now = new Date(2026, 10, 8, 12);
  let draft = updateDraft({}, 'Found a blue water bottle', now);
  assert.equal(draft.type, 'FOUND');
  assert.equal(draft.category, 'Accessories');
  assert.deepEqual(missingFields(draft), ['location', 'itemDate']);
  draft = updateDraft(draft, 'it was in the computer lab on friday', now);
  assert.equal(draft.location, 'Computer Lab');
  assert.equal(draft.itemDate, '2026-11-06');
  assert.equal(draft.type, 'FOUND');
});

test('assistant date and place rules', () => {
  const now = new Date(2026, 10, 8, 12);
  assert.equal(parseDate('3 days ago', now), '2026-11-05');
  assert.equal(parseDate('on 2/11', now), '2026-11-02');
  assert.equal(parseDate('12 dec', now), '2025-12-12'); // never in the future
  assert.equal(parseDate('last sunday', now), '2026-11-01');
  assert.equal(parseDate('no date here', now), undefined);
  assert.equal(parseLocation('near the seminar hall'), 'Auditorium');
  assert.equal(parseLocation('in the lab'), 'Labs');
  // "found my wallet" means it's back - not a found report, so the chat asks.
  assert.equal(parseType('I found my wallet, never mind'), undefined);
  assert.equal(parseType('is this yours? lying near the gate'), 'FOUND');
  assert.equal(parseType('blue umbrella'), undefined);
});
