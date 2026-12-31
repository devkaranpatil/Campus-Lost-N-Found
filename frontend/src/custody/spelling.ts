/** Words people use to name things that get lost. Suggestions only ever come from this list. */
const ITEM_WORDS = `adapter airpods backpack badge bag belt blazer book bottle bracelet cable calculator camera cap card
  cardholder chain charger coat earbuds earphones earring eraser flask folder glasses handbag handkerchief headphones
  headset helmet highlighter hoodie jacket journal key keyboard keychain laptop licence lunchbox marker mobile mouse
  necklace neckband notebook notes novel pen pencil pendrive phone pouch powerbank purse racket register ring ruler
  scarf shirt shoes slippers smartwatch speaker spectacles stapler sunglasses sweater sweatshirt tablet textbook tiffin
  umbrella wallet watch`.split(/\s+/);

/** Correct words that look like a misspelt item. */
const OTHER_WORDS = new Set(`back ball bat bell bike black blue bluetooth board boat box brown cards care cart case cash
  cell chair clock cloth coin coins college cord cover gear glass gold green grey hand head house keys kit lab lamp leather
  license light lock maths metal mobiles note pack pad paper parker patch pocket power pins plastic rack red ring rings
  room rope school shell shoe short shorts sheet silver small smart sports steel stick student table tag tape titan tool
  tools torch touch toy train wall water white wire wired wireless wooden`.split(/\s+/));

/** Letters that sound alike become one, so "kalculator" and "calculator" agree. */
const sound = (word: string) => word.replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/[cq]/g, 'k').replace(/z/g, 's').replace(/(.)\1+/g, '$1');

/** How many letters to add, drop, change or swap to turn one word into the other. */
const distance = (a: string, b: string) => {
  const rows = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i += 1) {
    rows[i] = [i];
    for (let j = 1; j <= b.length; j += 1) {
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
    }
  }
  return rows[a.length][b.length];
};

const known = (word: string) => [word, `${word}s`, word.replace(/s$/, ''), word.replace(/es$/, '')].some((form) => ITEM_WORDS.includes(form) || OTHER_WORDS.has(form));

const correct = (typed: string) => {
  const word = typed.toLowerCase();
  if (word.length < 4 || known(word)) return typed;
  const heard = sound(word);
  let best = { word: '', off: Infinity };
  for (const item of ITEM_WORDS) {
    const target = sound(item);
    if (item.length < 4 || target[0] !== heard[0]) continue;
    const off = distance(heard, target);
    if (off <= (Math.min(word.length, item.length) >= 8 ? 2 : 1) && off < best.off) best = { word: item, off };
  }
  if (!best.word) return typed;
  return typed[0] === typed[0].toUpperCase() ? best.word[0].toUpperCase() + best.word.slice(1) : best.word;
};

/** The name with misspelt items corrected ("Black kalculaor" -> "Black calculator"), or null when nothing looks wrong. */
export const suggestName = (name: string) => {
  const better = name.replace(/[a-z]+/gi, correct);
  return better === name ? null : better;
};
