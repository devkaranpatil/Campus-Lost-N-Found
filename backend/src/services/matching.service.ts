/**
 * Implements reusable backend business logic for matching.service.ts.
 *
 * File: backend/src/services/matching.service.ts
 */

import Item, { type IItem } from '../models/Item.model';
import Notification from '../models/Notification.model';
import { sendMatchEmail } from './email.service';

const STOP_WORDS = new Set(['the', 'and', 'with', 'from', 'that', 'this', 'was', 'were', 'for', 'near', 'lost', 'found', 'item']);

const tokensFor = (value: string) =>
  new Set(
    value
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((token) => token.length > 2 && !STOP_WORDS.has(token))
  );

const sharedTokens = (a: Set<string>, b: Set<string>) =>
  [...a].filter((token) => b.has(token)).length;

const matchScore = (lost: IItem, found: IItem) => {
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
  return score;
};

type PopulatedReporter = { _id: unknown; name: string; email: string };

/** Creates one notification per new, likely lost/found match. */
export const createMatchAlerts = async (foundItem: IItem) => {
  if (foundItem.type !== 'FOUND' || foundItem.status !== 'OPEN') return 0;

  const candidates = await Item.find({
    type: 'LOST',
    status: 'OPEN',
    category: foundItem.category,
    reporter: { $ne: foundItem.reporter },
  }).populate('reporter', 'name email');

  let created = 0;
  for (const lostItem of candidates) {
    if (matchScore(lostItem, foundItem) < 55) continue;
    const reporter = lostItem.reporter as unknown as PopulatedReporter;
    try {
      await Notification.create({
        recipient: String(reporter._id),
        type: 'MATCH_FOUND',
        title: 'Possible match found',
        message: `A found report for "${foundItem.title}" may match your lost item "${lostItem.title}".`,
        sourceItem: foundItem._id,
        matchedItem: lostItem._id,
      });
    } catch (error) {
      // The compound unique index prevents duplicate alerts during concurrent reports.
      if ((error as { code?: number }).code === 11000) continue;
      throw error;
    }

    created += 1;
    try {
      await sendMatchEmail({
        recipientEmail: reporter.email,
        recipientName: reporter.name,
        lostTitle: lostItem.title,
        foundTitle: foundItem.title,
        itemId: String(foundItem._id),
      });
    } catch (error) {
      // Notifications remain available in-app even when a mail provider is unavailable.
      console.error('Could not send match email:', (error as Error).message);
    }
  }
  return created;
};
