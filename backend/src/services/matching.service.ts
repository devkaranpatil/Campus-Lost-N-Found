import Item, { type IItem, type ItemImage } from '../models/Item.model';
import User from '../models/User.model';
import { sendMatchEmail } from './email.service';
import { hammingDistance, itemImages } from './imageStorage.service';
import { notify } from './notification.service';
import { wantsAlert } from './notificationPrefs';

const STOP_WORDS = new Set(['the', 'and', 'with', 'from', 'that', 'this', 'was', 'were', 'for', 'near', 'lost', 'found', 'item', 'has', 'have', 'its', 'one']);

/**
 * Words people use interchangeably for the same thing. Every word maps to
 * the first word of its group, so "AirPods" and "earbuds" count as shared.
 */
const SYNONYM_GROUPS = [
  ['earbuds', 'earphones', 'headphones', 'airpods', 'buds', 'headset', 'tws', 'earpods', 'neckband'],
  ['phone', 'mobile', 'smartphone', 'iphone', 'cellphone', 'android', 'pixel', 'galaxy'],
  ['laptop', 'macbook', 'chromebook', 'thinkpad'],
  ['charger', 'adapter', 'adaptor', 'cable', 'charging', 'powerbank'],
  ['wallet', 'purse', 'cardholder', 'billfold'],
  ['bag', 'backpack', 'rucksack', 'satchel', 'sling', 'tote', 'handbag'],
  ['bottle', 'flask', 'sipper', 'tumbler', 'thermos'],
  ['glasses', 'spectacles', 'specs', 'eyeglasses', 'sunglasses', 'shades', 'goggles'],
  ['key', 'keys', 'keychain', 'keyring'],
  ['idcard', 'id', 'identity', 'badge', 'lanyard'],
  ['watch', 'smartwatch', 'fitbit', 'wristwatch'],
  ['jacket', 'hoodie', 'sweater', 'sweatshirt', 'coat', 'blazer', 'windcheater'],
  ['umbrella', 'brolly'],
  ['calculator', 'calc'],
  ['pen', 'pencil', 'marker', 'stylus'],
  ['book', 'textbook', 'novel', 'paperback'],
  ['pendrive', 'usb', 'flashdrive', 'thumbdrive'],
  ['jewellery', 'jewelry', 'ring', 'bracelet', 'necklace', 'chain', 'earring', 'pendant'],
  ['tablet', 'ipad'],
];

const CANONICAL = new Map<string, string>();
for (const group of SYNONYM_GROUPS) {
  for (const word of group) CANONICAL.set(word, group[0]);
}

/** Maps a word to its canonical form: synonyms first, then a light plural strip. */
export const normalizeToken = (word: string) => {
  const direct = CANONICAL.get(word);
  if (direct) return direct;
  if (word.endsWith('ies') && word.length > 4) return CANONICAL.get(`${word.slice(0, -3)}y`) ?? `${word.slice(0, -3)}y`;
  if (word.endsWith('s') && !word.endsWith('ss') && word.length > 3) {
    const singular = word.slice(0, -1);
    return CANONICAL.get(singular) ?? singular;
  }
  return word;
};

/** Lost/found pairs scoring below this are not considered a likely match. */
export const MATCH_THRESHOLD = 55;

export const tokensFor = (value: string) =>
  new Set(
    value
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((token) => token.length > 1 && !STOP_WORDS.has(token))
      .map(normalizeToken)
      .filter((token) => token.length > 2 || CANONICAL.has(token))
  );

const sharedTokens = (a: Set<string>, b: Set<string>) =>
  [...a].filter((token) => b.has(token)).length;

/** Smallest Hamming distance between any photo of one report and any of the other. */
const closestImageDistance = (a: ItemImage[], b: ItemImage[]) => {
  let best = Infinity;
  for (const left of a) {
    for (const right of b) {
      if (left.hash && right.hash) best = Math.min(best, hammingDistance(left.hash, right.hash));
    }
  }
  return best;
};

type MatchFields = Pick<IItem, 'title' | 'description' | 'location' | 'itemDate'> & {
  images?: ItemImage[];
  image?: ItemImage;
};

export const matchScore = (lost: MatchFields, found: MatchFields) => {
  const lostTitle = tokensFor(lost.title);
  const foundTitle = tokensFor(found.title);
  const lostAll = tokensFor(`${lost.title} ${lost.description}`);
  const foundAll = tokensFor(`${found.title} ${found.description}`);
  const dateDistance = Math.abs(lost.itemDate.getTime() - found.itemDate.getTime()) / 86_400_000;

  let score = 40; // candidates always share a category
  score += Math.min(sharedTokens(lostTitle, foundTitle) * 25, 40);
  score += Math.min(sharedTokens(lostAll, foundAll) * 6, 18);
  if (lost.location === found.location) score += 10;
  if (dateDistance <= 14) score += 8;
  else if (dateDistance <= 45) score += 4;

  // Visually similar photos are strong evidence (distance out of 64 bits).
  const imageDistance = closestImageDistance(itemImages(lost), itemImages(found));
  if (imageDistance <= 10) score += 20;
  else if (imageDistance <= 16) score += 10;
  return score;
};

type Recipient = { _id: unknown; name: string; email: string; emailAlerts?: Map<string, boolean> };

/**
 * Creates one notification per new, likely lost/found match. Works in both
 * directions: a new FOUND report alerts the owners of matching LOST
 * reports, and a new LOST report alerts its own owner about matching FOUND
 * reports that were filed earlier. The alert always points at the found
 * item (sourceItem) so the owner can go and claim it.
 *
 * Returns the number of alerts created. Emails are sent in the background
 * so a slow mail server never delays the report submission.
 */
export const createMatchAlerts = async (newItem: IItem) => {
  if (newItem.status !== 'OPEN') return 0;

  const isFound = newItem.type === 'FOUND';
  const candidates = await Item.find({
    type: isFound ? 'LOST' : 'FOUND',
    status: 'OPEN',
    category: newItem.category,
    reporter: { $ne: newItem.reporter },
  }).populate('reporter', 'name email emailAlerts');

  // For a new LOST report the recipient is always its own reporter.
  const lostOwner = isFound
    ? null
    : await User.findById(newItem.reporter).select('name email emailAlerts');

  let created = 0;
  for (const candidate of candidates) {
    const lost = isFound ? candidate : newItem;
    const found = isFound ? newItem : candidate;
    if (matchScore(lost, found) < MATCH_THRESHOLD) continue;

    const recipient = (isFound ? candidate.reporter : lostOwner) as unknown as Recipient | null;
    if (!recipient) continue;

    const notification = await notify({
      recipient: String(recipient._id),
      type: 'MATCH_FOUND',
      title: 'Possible match found',
      message: `A found report for "${found.title}" may match your lost item "${lost.title}".`,
      link: `/items/${String(found._id)}`,
      sourceItem: String(found._id),
      matchedItem: String(lost._id),
    });
    if (!notification) continue;

    created += 1;
    if (!wantsAlert({ emailAlerts: recipient.emailAlerts }, 'email', 'MATCH_FOUND')) continue;
    void sendMatchEmail({
      recipientEmail: recipient.email,
      recipientName: recipient.name,
      lostTitle: lost.title,
      foundTitle: found.title,
      itemId: String(found._id),
    }).catch((error: unknown) => {
      // Notifications remain available in-app even when a mail provider is unavailable.
      console.error('Could not send match email:', (error as Error).message);
    });
  }

  return created;
};
