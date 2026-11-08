import Item, {
  CAMPUS_LOCATIONS,
  ITEM_CATEGORIES,
  type CampusLocation,
  type IItem,
  type ItemCategory,
  type ItemType,
} from '../models/Item.model';
import { matchScore } from './matching.service';

/**
 * Rule-based reading of a free-text description ("lost my black boAt
 * earbuds near the canteen yesterday"). No AI service: just keyword lists,
 * so it is free, offline and predictable. Unknown phrasing simply leaves a
 * field empty and the chat asks for it.
 */

export interface AssistantDraft {
  type?: ItemType;
  category?: ItemCategory;
  location?: CampusLocation;
  /** yyyy-mm-dd */
  itemDate?: string;
  title?: string;
  description?: string;
}

const LOST_PATTERNS = [
  /\blost\b/, /\blosing\b/, /\bmissing\b/, /\bmisplaced\b/, /\bcan'?t find\b/, /\bcannot find\b/,
  /\bleft (?:my|it|them|behind)\b/, /\bforgot (?:my|it)\b/, /\bdropped my\b/, /\bhave you seen\b/, /\bstolen\b/,
];
const FOUND_PATTERNS = [
  /\bfound\b/, /\bpicked (?:it |them )?up\b/, /\bcame across\b/, /\bspotted\b/, /\bsomeone left\b/,
  /\blying (?:on|in|near|at|around)\b/, /\bhanded (?:it )?in\b/, /\bis this yours\b/, /\bwhose\b/, /\bunattended\b/,
];

/** Keyword -> category. Checked by position in the sentence: the first item mentioned wins. */
const CATEGORY_KEYWORDS: [ItemCategory, string[]][] = [
  ['ID Cards', ['id card', 'identity card', 'college id', 'student id', 'id', 'aadhaar', 'aadhar', 'pan card', 'license', 'licence', 'badge', 'lanyard', 'library card']],
  ['Wallets', ['wallet', 'purse', 'cardholder', 'card holder', 'pouch']],
  ['Keys', ['keys', 'key', 'keychain', 'key chain', 'keyring']],
  ['Electronics', ['phone', 'mobile', 'smartphone', 'iphone', 'laptop', 'macbook', 'tablet', 'ipad', 'earbuds', 'earphones', 'headphones', 'airpods', 'buds', 'headset', 'charger', 'adapter', 'cable', 'power bank', 'powerbank', 'pendrive', 'pen drive', 'usb', 'mouse', 'smartwatch', 'speaker', 'calculator', 'camera', 'hard disk', 'hard drive']],
  ['Study Material', ['notebook', 'notes', 'journal', 'assignment', 'lab manual', 'manual', 'file', 'folder', 'register']],
  ['Books', ['book', 'textbook', 'novel', 'reference book']],
  ['Stationery', ['pen', 'pencil', 'pencil box', 'geometry box', 'compass box', 'eraser', 'marker', 'highlighter', 'ruler', 'stapler']],
  ['Bags', ['bag', 'backpack', 'rucksack', 'sling bag', 'laptop bag', 'tote', 'handbag', 'duffel']],
  ['Clothing', ['jacket', 'hoodie', 'sweater', 'sweatshirt', 'shirt', 't-shirt', 'tshirt', 'coat', 'blazer', 'cap', 'scarf', 'shoes', 'shoe', 'slippers', 'apron', 'lab coat']],
  ['Accessories', ['watch', 'glasses', 'spectacles', 'specs', 'sunglasses', 'bottle', 'water bottle', 'flask', 'umbrella', 'ring', 'bracelet', 'necklace', 'chain', 'earring', 'belt', 'hairband', 'tiffin', 'lunch box', 'lunchbox']],
];

/** Phrase -> campus location. Longer phrases are tried first ("computer lab" before "lab"). */
const LOCATION_ALIASES: [string, CampusLocation][] = [
  ['computer lab', 'Computer Lab'],
  ['cc lab', 'Computer Lab'],
  ['programming lab', 'Computer Lab'],
  ['canteen area', 'Canteen Area'],
  ['main building', 'Main Building'],
  ['admin building', 'Main Building'],
  ['admin block', 'Main Building'],
  ['main gate', 'Main Building'],
  ['reading room', 'Library'],
  ['library', 'Library'],
  ['canteen', 'Canteen'],
  ['cafeteria', 'Canteen'],
  ['cafe', 'Canteen'],
  ['food court', 'Canteen'],
  ['mess', 'Canteen'],
  ['laboratory', 'Labs'],
  ['labs', 'Labs'],
  ['lab', 'Labs'],
  ['seminar hall', 'Auditorium'],
  ['auditorium', 'Auditorium'],
  ['parking lot', 'Parking Lot'],
  ['bike stand', 'Parking'],
  ['parking', 'Parking'],
  ['sports field', 'Sports Field'],
  ['sports ground', 'Sports Ground'],
  ['playground', 'Sports Ground'],
  ['ground', 'Sports Ground'],
  ['basketball court', 'Sports Ground'],
  ['gym', 'Sports Ground'],
  ['hostel', 'Hostel'],
];

const COLORS = ['black', 'white', 'grey', 'gray', 'silver', 'gold', 'golden', 'red', 'maroon', 'pink', 'orange', 'yellow', 'green', 'blue', 'navy', 'purple', 'violet', 'brown', 'beige', 'transparent'];
const BRANDS = ['boat', 'apple', 'samsung', 'oneplus', 'redmi', 'xiaomi', 'mi', 'realme', 'oppo', 'vivo', 'iqoo', 'motorola', 'nokia', 'google', 'pixel', 'hp', 'dell', 'lenovo', 'asus', 'acer', 'msi', 'sony', 'jbl', 'noise', 'boult', 'skullcandy', 'casio', 'titan', 'fastrack', 'fossil', 'milton', 'cello', 'wildcraft', 'skybags', 'american tourister', 'puma', 'nike', 'adidas', 'reebok', 'parker', 'reynolds', 'classmate', 'ray-ban', 'rayban'];
const BRAND_DISPLAY: Record<string, string> = { boat: 'boAt', hp: 'HP', jbl: 'JBL', msi: 'MSI', oneplus: 'OnePlus', iqoo: 'iQOO', mi: 'Mi', 'ray-ban': 'Ray-Ban', rayban: 'Ray-Ban' };

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRegex = (phrase: string) => new RegExp(`(?:^|[^a-z0-9])${escapeRegex(phrase)}(?=$|[^a-z0-9])`);

const normalize = (text: string) =>
  ` ${text.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ')} `;

const toIsoDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const daysBefore = (now: Date, days: number) => {
  const date = new Date(now);
  date.setDate(date.getDate() - days);
  return date;
};

/** First keyword hit by position: returns [value, matched phrase]. */
const firstHit = <T>(text: string, table: [T, string[]][]) => {
  let best: { value: T; phrase: string; index: number } | null = null;
  for (const [value, phrases] of table) {
    for (const phrase of phrases) {
      const match = wordRegex(phrase).exec(text);
      if (match && (!best || match.index < best.index || (match.index === best.index && phrase.length > best.phrase.length))) {
        best = { value, phrase, index: match.index };
      }
    }
  }
  return best;
};

export const parseType = (text: string): ItemType | undefined => {
  const t = normalize(text);
  const lost = LOST_PATTERNS.filter((pattern) => pattern.test(t)).length;
  const found = FOUND_PATTERNS.filter((pattern) => pattern.test(t)).length;
  // "found my wallet" means it is back - treat "found my" as not a found report.
  const foundOwn = /\bfound my\b/.test(t);
  if (found > lost && !foundOwn) return 'FOUND';
  if (lost > found || (lost > 0 && foundOwn)) return 'LOST';
  return undefined;
};

export const parseCategory = (text: string) => firstHit(normalize(text), CATEGORY_KEYWORDS);

export const parseLocation = (text: string): CampusLocation | undefined => {
  const t = normalize(text);
  for (const [alias, location] of LOCATION_ALIASES) {
    if (wordRegex(alias).test(t)) return location;
  }
  return undefined;
};

/** Understands today/yesterday/N days ago/weekdays/12 Nov/12-11(-2026). Never returns a future date. */
export const parseDate = (text: string, now = new Date()): string | undefined => {
  const t = normalize(text);
  if (/\bday before yesterday\b/.test(t)) return toIsoDate(daysBefore(now, 2));
  if (/\byesterday\b|\blast night\b/.test(t)) return toIsoDate(daysBefore(now, 1));
  if (/\btoday\b|\bthis morning\b|\bthis afternoon\b|\bthis evening\b|\btonight\b|\bjust now\b/.test(t)) return toIsoDate(now);

  const ago = /\b(\d{1,2}|a|one|two|three|four|five|six|seven) (day|days|week|weeks) ago\b/.exec(t);
  if (ago) {
    const words: Record<string, number> = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };
    const amount = words[ago[1]] ?? Number(ago[1]);
    return toIsoDate(daysBefore(now, ago[2].startsWith('week') ? amount * 7 : amount));
  }

  const weekday = new RegExp(`\\b(?:on|last|this)? ?(${WEEKDAYS.join('|')})\\b`).exec(t);
  if (weekday) {
    const target = WEEKDAYS.indexOf(weekday[1]);
    let diff = (now.getDay() - target + 7) % 7;
    if (diff === 0 && /\blast\b/.test(weekday[0])) diff = 7;
    return toIsoDate(daysBefore(now, diff));
  }

  const numeric = /\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b/.exec(t);
  const named =
    new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? (${MONTHS.join('|')})[a-z]*\\b`).exec(t) ??
    new RegExp(`\\b(${MONTHS.join('|')})[a-z]* (\\d{1,2})(?:st|nd|rd|th)?\\b`).exec(t);
  let day: number | undefined;
  let month: number | undefined;
  let year = now.getFullYear();
  if (numeric) {
    // Indian convention: day first.
    day = Number(numeric[1]);
    month = Number(numeric[2]) - 1;
    if (numeric[3]) year = Number(numeric[3].length === 2 ? `20${numeric[3]}` : numeric[3]);
  } else if (named) {
    const [a, b] = [named[1], named[2]];
    day = Number(/\d/.test(a) ? a : b);
    month = MONTHS.indexOf((/\d/.test(a) ? b : a).slice(0, 3));
  }
  if (day !== undefined && month !== undefined && month >= 0 && month < 12 && day >= 1 && day <= 31) {
    let date = new Date(year, month, day);
    if (date > now && !numeric?.[3]) date = new Date(year - 1, month, day);
    if (date <= now) return toIsoDate(date);
  }
  return undefined;
};

const titleCase = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/** A short title like "Black boAt earbuds" from colour, brand and the item word. */
export const buildTitle = (text: string, itemPhrase?: string): string | undefined => {
  const t = normalize(text);
  const color = COLORS.find((value) => wordRegex(value).test(t));
  const brand = BRANDS.find((value) => wordRegex(value).test(t));
  const parts = [color, brand && (BRAND_DISPLAY[brand] ?? titleCase(brand)), itemPhrase].filter(Boolean) as string[];
  if (!itemPhrase) return undefined;
  const title = parts.join(' ');
  return titleCase(title).slice(0, 100);
};

/** Reads one message and merges it over what the conversation already knows. */
export const updateDraft = (previous: AssistantDraft, text: string, now = new Date()): AssistantDraft => {
  const category = parseCategory(text);
  const parsed: AssistantDraft = {
    type: parseType(text),
    category: category?.value,
    location: parseLocation(text),
    itemDate: parseDate(text, now),
    title: buildTitle(text, category?.phrase),
  };
  const merged: AssistantDraft = { ...previous };
  for (const [key, value] of Object.entries(parsed) as [keyof AssistantDraft, string | undefined][]) {
    if (value) (merged as Record<string, string>)[key] = value;
  }
  const trimmed = text.trim().replace(/\s+/g, ' ');
  merged.description = [previous.description, trimmed].filter(Boolean).join(' ').slice(0, 1000);
  return merged;
};

export const missingFields = (draft: AssistantDraft) =>
  (['type', 'category', 'location', 'itemDate'] as const).filter((field) => !draft[field]);

/**
 * Open reports of the opposite kind that look like the draft. Uses the same
 * scoring as match alerts, with a slightly lower bar because the student is
 * actively looking.
 */
export const findDraftMatches = async (draft: AssistantDraft, limit = 5): Promise<IItem[]> => {
  if (!draft.category) return [];
  const wantType: ItemType | undefined = draft.type === 'LOST' ? 'FOUND' : draft.type === 'FOUND' ? 'LOST' : undefined;
  const candidates = await Item.find({
    status: 'OPEN',
    category: draft.category,
    ...(wantType ? { type: wantType } : {}),
  })
    .sort({ createdAt: -1 })
    .limit(200)
    .populate('reporter', 'name');

  const probe = {
    title: draft.title || draft.description || '',
    description: draft.description || '',
    location: draft.location as CampusLocation,
    itemDate: draft.itemDate ? new Date(draft.itemDate) : new Date(),
  };
  return candidates
    .map((item) => ({ item, score: draft.type === 'FOUND' ? matchScore(item, probe) : matchScore(probe, item) }))
    .filter(({ score }) => score >= 50)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ item }) => item);
};

const FIELD_QUESTIONS: Record<string, string> = {
  type: 'Did you lose this, or did you find it?',
  category: `What kind of item is it? (for example: ${ITEM_CATEGORIES.slice(0, 5).join(', ').toLowerCase()}…)`,
  location: `Where on campus? (for example: ${CAMPUS_LOCATIONS.slice(0, 4).join(', ').toLowerCase()}…)`,
  itemDate: 'When was it? (today, yesterday, last Friday, 12 Nov…)',
};

/** The assistant's reply text for the current state of the conversation. */
export const composeReply = (draft: AssistantDraft, matchCount: number) => {
  const known: string[] = [];
  if (draft.title || draft.category) known.push(draft.title ? `"${draft.title}"` : `something in ${draft.category}`);
  if (draft.location) known.push(`at the ${draft.location}`);
  if (draft.itemDate) known.push(`on ${draft.itemDate}`);
  const verb = draft.type === 'LOST' ? 'You lost' : draft.type === 'FOUND' ? 'You found' : 'Noted';
  const summary = known.length ? `${verb} ${known.join(' ')}.` : "I couldn't pick out the item yet.";

  const missing = missingFields(draft);
  const matches =
    matchCount > 0
      ? ` I found ${matchCount} ${draft.type === 'FOUND' ? 'lost report' : 'report'}${matchCount === 1 ? '' : 's'} that could match - take a look below.`
      : draft.category
        ? ' No matching reports yet.'
        : '';
  const next = missing.length ? ` ${FIELD_QUESTIONS[missing[0]]}` : ' Everything I need is here - you can create the report now.';
  return `${summary}${matches}${next}`;
};
