import Item from '../models/Item.model';

const DAY_MS = 86_400_000;

const median = (values: number[]) => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

const topCounts = (values: string[], limit: number) => {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([label, count]) => ({ label, count }));
};

/** Start of the ISO week (Monday, 00:00 UTC) containing `date`. */
const weekStart = (date: Date) => {
  const day = (date.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - day));
};

/**
 * Guard desk insights, computed in memory - fine at campus scale (a few
 * thousand reports). Move to an aggregation pipeline if that grows.
 */
export const buildAnalytics = async (now = new Date(), weeks = 8) => {
  const items = await Item.find()
    .select('type status location category createdAt returnedTo.returnDate')
    .lean();

  const returned = items.filter((item) => item.status === 'RETURNED');
  const daysToReturn = returned
    .filter((item) => item.returnedTo?.returnDate)
    .map((item) => (new Date(item.returnedTo!.returnDate).getTime() - new Date(item.createdAt).getTime()) / DAY_MS);

  const firstWeek = weekStart(new Date(now.getTime() - (weeks - 1) * 7 * DAY_MS));
  const weekly = Array.from({ length: weeks }, (_, index) => ({
    weekStart: new Date(firstWeek.getTime() + index * 7 * DAY_MS).toISOString().slice(0, 10),
    lost: 0,
    found: 0,
    returned: 0,
  }));
  const bucket = (date: Date) => Math.floor((weekStart(date).getTime() - firstWeek.getTime()) / (7 * DAY_MS));
  for (const item of items) {
    const created = bucket(new Date(item.createdAt));
    if (created >= 0 && created < weeks) {
      if (item.type === 'LOST') weekly[created].lost += 1;
      else weekly[created].found += 1;
    }
    if (item.returnedTo?.returnDate) {
      const back = bucket(new Date(item.returnedTo.returnDate));
      if (back >= 0 && back < weeks) weekly[back].returned += 1;
    }
  }

  const medianDays = median(daysToReturn);
  return {
    total: items.length,
    returned: returned.length,
    returnRate: items.length ? Math.round((returned.length / items.length) * 100) : 0,
    medianDaysToReturn: medianDays === null ? null : Math.round(medianDays * 10) / 10,
    hotSpots: topCounts(items.map((item) => item.location), 6),
    topCategories: topCounts(items.map((item) => item.category), 6),
    weekly,
  };
};
