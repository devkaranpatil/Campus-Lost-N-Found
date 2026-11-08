import { Request, Response } from 'express';
import asyncHandler from 'express-async-handler';
import { CAMPUS_LOCATIONS, ITEM_CATEGORIES } from '../models/Item.model';
import { AppError } from '../utils/AppError';
import { serializeItem } from './item.controller';
import {
  composeReply,
  findDraftMatches,
  missingFields,
  updateDraft,
  type AssistantDraft,
} from '../services/assistant.service';

/** Keeps only valid, known values from the draft the client sends back. */
const readDraft = (value: unknown): AssistantDraft => {
  if (!value || typeof value !== 'object') return {};
  const raw = value as Record<string, unknown>;
  const draft: AssistantDraft = {};
  if (raw.type === 'LOST' || raw.type === 'FOUND') draft.type = raw.type;
  if ((ITEM_CATEGORIES as readonly unknown[]).includes(raw.category)) draft.category = raw.category as AssistantDraft['category'];
  if ((CAMPUS_LOCATIONS as readonly unknown[]).includes(raw.location)) draft.location = raw.location as AssistantDraft['location'];
  if (typeof raw.itemDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.itemDate)) draft.itemDate = raw.itemDate;
  if (typeof raw.title === 'string') draft.title = raw.title.slice(0, 100);
  if (typeof raw.description === 'string') draft.description = raw.description.slice(0, 1000);
  return draft;
};

// @route  POST /api/assistant/message   body: { text, draft? }
// @access Public (optional auth) - reads a description, returns what it understood and possible matches
export const assistantMessage = asyncHandler(async (req: Request, res: Response) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text) {
    throw new AppError(400, 'Tell me what you lost or found');
  }
  if (text.length > 500) {
    throw new AppError(400, 'Please keep it under 500 characters');
  }

  const draft = updateDraft(readDraft(req.body.draft), text);
  const matches = await findDraftMatches(draft);

  res.status(200).json({
    draft,
    missing: missingFields(draft),
    reply: composeReply(draft, matches.length),
    matches: matches.map((item) => serializeItem(item, req.user)),
  });
});
