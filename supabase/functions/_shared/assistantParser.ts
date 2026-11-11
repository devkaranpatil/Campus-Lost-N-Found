// Keyword parser for the chat helper, shared by Edge Functions.
// Began as a port of the Express backend and now also understands campus buildings, floors and areas.

export const ITEM_CATEGORIES = ['Electronics', 'ID Cards', 'Wallets', 'Keys', 'Books', 'Study Material', 'Stationery', 'Bags', 'Clothing', 'Accessories', 'Other'] as const;
export type ItemType = 'LOST' | 'FOUND';
export type ItemCategory = (typeof ITEM_CATEGORIES)[number];

/**
 * Campus places the helper understands: building code -> name and levels
 * (-1 basement, 0 ground...). Outdoor places have no levels. Kept in sync
 * with campus.buildings / campus.floors; a database test compares the two.
 */
export const PLACES: Record<string, { name: string; levels: number[] }> = {
  A1: { name: 'A1 building', levels: [0, 1, 2, 3, 4, 5] },
  A2: { name: 'A2 building', levels: [0, 1, 2, 3] },
  A3: { name: 'A3 building', levels: [0, 1, 2, 3, 4, 5] },
  F: { name: 'F building', levels: [-1, 0, 1, 2, 3, 4, 5] },
  CANTEEN: { name: 'Canteen building', levels: [0, 1, 2, 3, 4, 5] },
  GH: { name: "Girls' hostel", levels: [0, 1, 2, 3, 4, 5] },
  BH: { name: "Boys' hostel", levels: [0, 1, 2, 3, 4, 5] },
  FABLAB: { name: 'Fab Lab', levels: [0] },
  EDC: { name: 'Sports dept / EDC', levels: [0] },
  BASKETBALL: { name: 'Basketball court', levels: [] },
  GROUND: { name: 'Volleyball / cricket ground', levels: [] },
  LAWN: { name: 'Lawn', levels: [] },
  GATE: { name: 'Main gate', levels: [] },
  OTHER: { name: 'Not sure / somewhere else', levels: [] },
};

export const floorLabel = (level: number) =>
  level < 0 ? 'Basement' : level === 0 ? 'Ground floor' : level === 1 ? '1st floor' : level === 2 ? '2nd floor' : level === 3 ? '3rd floor' : `${level}th floor`;

/** A place the helper picked out. `area` is an area name on that floor. */
export interface PlaceRef {
  building: string;
  level?: number;
  area?: string;
}

/**
 * Rule-based reading of a free-text description ("lost my black boAt
 * earbuds near the canteen yesterday"). No AI service: just keyword lists,
 * so it is free, offline and predictable. Unknown phrasing simply leaves a
 * field empty and the chat asks for it.
 */

export interface AssistantDraft {
  type?: ItemType;
  category?: ItemCategory;
  /** A code from PLACES. */
  building?: string;
  level?: number;
  /** An area name on that floor, e.g. "Library". */
  area?: string;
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

/**
 * Phrase -> place. Order matters: the first phrase found in the message
 * wins. Building codes come first so "gym bag lost in a3" means A3; later
 * hits in the same building fill in a floor or area ("a2 library").
 * The optional third entry lists following words that mean the phrase is
 * an item, not a place ("library card", "gym bag").
 */
export const PLACE_ALIASES: [string, PlaceRef, string[]?][] = [
  ['a1', { building: 'A1' }],
  ['a2', { building: 'A2' }],
  ['a3', { building: 'A3' }],
  ['f building', { building: 'F' }],
  ['f block', { building: 'F' }],
  ['reading hall', { building: 'A2', level: 1, area: 'Reading hall' }],
  ['reading room', { building: 'A2', level: 1, area: 'Reading hall' }],
  ['library', { building: 'A2', level: 1, area: 'Library' }, ['card', 'book', 'books']],
  ['main auditorium', { building: 'F', level: 0, area: 'Main auditorium' }],
  ['auditorium', { building: 'F', level: 0, area: 'Main auditorium' }],
  ['table tennis', { building: 'F', level: -1, area: 'Table tennis' }, ['bat', 'racket', 'ball']],
  ['gymnasium', { building: 'F', level: -1, area: 'Gym' }],
  ['gym', { building: 'F', level: -1, area: 'Gym' }, ['bag', 'bottle', 'shoes', 'gloves']],
  ['admin office', { building: 'A1', level: 1, area: 'Admin office' }],
  ['admin block', { building: 'A1', level: 1, area: 'Admin office' }],
  ['placement office', { building: 'A1', level: 1, area: 'T&P office' }],
  ['placement cell', { building: 'A1', level: 1, area: 'T&P office' }],
  ['t&p', { building: 'A1', level: 1, area: 'T&P office' }],
  ['tnp', { building: 'A1', level: 1, area: 'T&P office' }],
  ['fab lab', { building: 'FABLAB', level: 0, area: 'Fab Lab' }],
  ['fablab', { building: 'FABLAB', level: 0, area: 'Fab Lab' }],
  ['robotics', { building: 'EDC', level: 0, area: 'Robotics club workshop' }],
  ['sports department', { building: 'EDC', level: 0, area: 'Sports department' }],
  ['sports dept', { building: 'EDC', level: 0, area: 'Sports department' }],
  ['edc', { building: 'EDC', level: 0, area: 'EDC' }],
  ['canteen', { building: 'CANTEEN' }],
  ['cafeteria', { building: 'CANTEEN' }],
  ['cafe', { building: 'CANTEEN' }],
  ['food court', { building: 'CANTEEN' }],
  ['mess', { building: 'CANTEEN' }],
  ['girls hostel', { building: 'GH' }],
  ["girls' hostel", { building: 'GH' }],
  ["girl's hostel", { building: 'GH' }],
  ['ladies hostel', { building: 'GH' }],
  ['boys hostel', { building: 'BH' }],
  ["boys' hostel", { building: 'BH' }],
  ["boy's hostel", { building: 'BH' }],
  ['basketball court', { building: 'BASKETBALL' }],
  ['volleyball court', { building: 'GROUND' }],
  ['volleyball ground', { building: 'GROUND' }],
  ['cricket ground', { building: 'GROUND' }],
  ['cricket nets', { building: 'GROUND' }],
  ['sports ground', { building: 'GROUND' }],
  ['playground', { building: 'GROUND' }],
  ['ground', { building: 'GROUND' }, ['floor']],
  ['lawn', { building: 'LAWN' }],
  ['garden', { building: 'LAWN' }],
  ['main gate', { building: 'GATE' }],
  ['gate', { building: 'GATE' }],
];

const COLORS = ['black', 'white', 'grey', 'gray', 'silver', 'gold', 'golden', 'red', 'maroon', 'pink', 'orange', 'yellow', 'green', 'blue', 'navy', 'purple', 'violet', 'brown', 'beige', 'transparent'];
const BRANDS = ['boat', 'apple', 'samsung', 'oneplus', 'redmi', 'xiaomi', 'mi', 'realme', 'oppo', 'vivo', 'iqoo', 'motorola', 'nokia', 'google', 'pixel', 'hp', 'dell', 'lenovo', 'asus', 'acer', 'msi', 'sony', 'jbl', 'noise', 'boult', 'skullcandy', 'casio', 'titan', 'fastrack', 'fossil', 'milton', 'cello', 'wildcraft', 'skybags', 'american tourister', 'puma', 'nike', 'adidas', 'reebok', 'parker', 'reynolds', 'classmate', 'ray-ban', 'rayban'];
const BRAND_DISPLAY: Record<string, string> = { boat: 'boAt', hp: 'HP', jbl: 'JBL', msi: 'MSI', oneplus: 'OnePlus', iqoo: 'iQOO', mi: 'Mi', 'ray-ban': 'Ray-Ban', rayban: 'Ray-Ban' };

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRegex = (phrase: string) => new RegExp(`(?:^|[^a-z0-9])${escapeRegex(phrase)}(?=$|[^a-z0-9])`);

/** Like wordRegex, but not when one of `not` follows ("library card"). */
const aliasRegex = (phrase: string, not?: string[]) =>
  new RegExp(`${wordRegex(phrase).source}${not ? `(?! (?:${not.map(escapeRegex).join('|')})(?=$|[^a-z0-9]))` : ''}`);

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

const ORDINALS: Record<string, number> = { first: 1, '1st': 1, second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, '4th': 4, fifth: 5, '5th': 5 };

/** A floor mentioned in a sentence: "second floor", "4th floor", "floor 3", "basement". */
export const parseLevel = (text: string): number | undefined => {
  const t = normalize(text);
  if (/\bbasement\b/.test(t)) return -1;
  if (/\bground floor\b/.test(t)) return 0;
  const named = /\b(first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th) floor\b/.exec(t);
  if (named) return ORDINALS[named[1]];
  const numbered = /\bfloor (?:no\.? ?|number )?(\d)\b/.exec(t) ?? /\b(\d)(?:st|nd|rd|th) floor\b/.exec(t);
  return numbered ? Number(numbered[1]) : undefined;
};

/** As parseLevel, plus one-word answers to "Which floor?": "2", "second", "ground". */
export const parseLevelAnswer = (text: string): number | undefined => {
  const said = parseLevel(text);
  if (said !== undefined) return said;
  const bare = /^(ground|basement|first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th|\d)$/.exec(text.trim().toLowerCase());
  if (!bare) return undefined;
  if (bare[1] === 'ground') return 0;
  if (bare[1] === 'basement') return -1;
  return ORDINALS[bare[1]] ?? Number(bare[1]);
};

export const parsePlace = (text: string): PlaceRef | undefined => {
  const t = normalize(text);
  const hits = PLACE_ALIASES.filter(([phrase, , not]) => aliasRegex(phrase, not).test(t)).map(([, place]) => place);
  if (hits.length === 0) return undefined;

  const place: PlaceRef = { ...hits[0] };
  for (const other of hits.slice(1)) {
    if (other.building !== place.building) continue;
    if (place.level === undefined && other.level !== undefined) place.level = other.level;
    if (place.area === undefined && other.area !== undefined && other.level === place.level) place.area = other.area;
  }

  const levels = PLACES[place.building].levels;
  if (place.level === undefined) {
    const said = parseLevel(text);
    if (said !== undefined && levels.includes(said)) place.level = said;
    else if (levels.length === 1) place.level = levels[0];
  }
  return place;
};

/** "Library, A2 building, 1st floor" - how the helper says a place back. */
export const describePlace = (draft: Pick<AssistantDraft, 'building' | 'level' | 'area'>): string | undefined => {
  if (!draft.building || !Object.hasOwn(PLACES, draft.building)) return undefined;
  const name = PLACES[draft.building].name;
  return [draft.area === name ? undefined : draft.area, name, draft.level === undefined ? undefined : floorLabel(draft.level)]
    .filter(Boolean)
    .join(', ');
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
/** A short answer to "Which hostel?": "girls", "the boys'", "boys, 3rd floor". */
const hostelAnswer = (text: string): PlaceRef | undefined => {
  const t = text.trim().toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ');
  const match = /^(?:the )?(girls?'?|girl's|ladies|boys?'?|boy's)(?: hostel)?(?:[ ,]+(.+))?$/.exec(t);
  if (!match) return undefined;
  const building = /^(?:girl|ladies)/.test(match[1]) ? 'GH' : 'BH';
  if (!match[2]) return { building };
  const level = parseLevelAnswer(match[2]);
  return level === undefined ? undefined : { building, level };
};

export const updateDraft = (previous: AssistantDraft, text: string, now = new Date()): AssistantDraft => {
  const merged: AssistantDraft = { ...previous };
  const category = parseCategory(text);
  const type = parseType(text);
  const itemDate = parseDate(text, now);
  const title = buildTitle(text, category?.phrase);
  if (type) merged.type = type;
  if (category) merged.category = category.value;
  if (itemDate) merged.itemDate = itemDate;
  if (title) merged.title = title;

  const place = parsePlace(text) ?? (merged.building ? undefined : hostelAnswer(text));
  if (place) {
    merged.building = place.building;
    delete merged.level;
    delete merged.area;
    if (place.level !== undefined) merged.level = place.level;
    if (place.area !== undefined) merged.area = place.area;
  } else if (merged.building && merged.level === undefined) {
    // Answering "Which floor?" with just "2nd floor" or "2".
    const level = parseLevelAnswer(text);
    if (level !== undefined && PLACES[merged.building]?.levels.includes(level)) merged.level = level;
  }

  const trimmed = text.trim().replace(/\s+/g, ' ');
  merged.description = [previous.description, trimmed].filter(Boolean).join(' ').slice(0, 1000);
  return merged;
};

const needsLevel = (draft: AssistantDraft) =>
  Boolean(draft.building && PLACES[draft.building]?.levels.length && draft.level === undefined);

export const missingFields = (draft: AssistantDraft): string[] => {
  const missing: string[] = [];
  if (!draft.type) missing.push('type');
  if (!draft.category) missing.push('category');
  if (!draft.building) missing.push('building');
  else if (needsLevel(draft)) missing.push('level');
  if (!draft.itemDate) missing.push('itemDate');
  return missing;
};

/** Keeps only valid, known values from the draft the browser sends back. */
export const sanitizeDraft = (value: unknown): AssistantDraft => {
  if (!value || typeof value !== 'object') return {};
  const raw = value as Record<string, unknown>;
  const draft: AssistantDraft = {};
  if (raw.type === 'LOST' || raw.type === 'FOUND') draft.type = raw.type;
  if ((ITEM_CATEGORIES as readonly unknown[]).includes(raw.category)) draft.category = raw.category as ItemCategory;
  if (typeof raw.building === 'string' && Object.hasOwn(PLACES, raw.building)) {
    draft.building = raw.building;
    if (typeof raw.level === 'number' && PLACES[raw.building].levels.includes(raw.level)) draft.level = raw.level;
    if (draft.level !== undefined && typeof raw.area === 'string' && raw.area.trim()) draft.area = raw.area.trim().slice(0, 60);
  }
  if (typeof raw.itemDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.itemDate)) draft.itemDate = raw.itemDate;
  if (typeof raw.title === 'string') draft.title = raw.title.slice(0, 100);
  if (typeof raw.description === 'string') draft.description = raw.description.slice(0, 1000);
  return draft;
};

const FIELD_QUESTIONS: Record<string, string> = {
  type: 'Did you lose this, or did you find it?',
  category: `What kind of item is it? (for example: ${ITEM_CATEGORIES.slice(0, 5).join(', ').toLowerCase()}…)`,
  building: 'Where on campus? (for example: A1, A2, A3, F building, the library, the canteen, a hostel…)',
  itemDate: 'When was it? (today, yesterday, last Friday, 12 Nov…)',
};

const questionFor = (field: string, draft: AssistantDraft, lastText: string) => {
  if (field === 'building' && /(?:^|[^a-z0-9])hostels?(?=$|[^a-z0-9])/.test(normalize(lastText))) {
    return "Which hostel: the girls' hostel or the boys' hostel?";
  }
  if (field === 'level' && draft.building) {
    const place = PLACES[draft.building];
    return `Which floor of the ${place.name}? (${place.levels.map(floorLabel).join(', ').toLowerCase()})`;
  }
  return FIELD_QUESTIONS[field];
};

/** The assistant's reply text for the current state of the conversation. */
export const composeReply = (draft: AssistantDraft, matchCount: number, lastText = '') => {
  const known: string[] = [];
  if (draft.title || draft.category) known.push(draft.title ? `"${draft.title}"` : `something in ${draft.category}`);
  const place = describePlace(draft);
  if (place) known.push(`at ${place}`);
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
  const next = missing.length ? ` ${questionFor(missing[0], draft, lastText)}` : ' Everything I need is here - you can create the report now.';
  return `${summary}${matches}${next}`;
};
