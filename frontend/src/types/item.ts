export const MAX_ITEM_PHOTOS = 4;
export const ITEM_CATEGORIES = [
  'Electronics',
  'ID Cards',
  'Wallets',
  'Keys',
  'Books',
  'Study Material',
  'Stationery',
  'Bags',
  'Clothing',
  'Accessories',
  'Other',
] as const;

export type ItemCategory = (typeof ITEM_CATEGORIES)[number];
