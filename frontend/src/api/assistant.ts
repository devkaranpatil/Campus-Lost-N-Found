import { invokeFunction } from './supabase';
import type { ItemCategory } from '../types/item';

export interface AssistantDraft {
  category?: ItemCategory;
  /** A building code, e.g. "A2". */
  building?: string;
  level?: number;
  /** An area name on that floor, e.g. "Library". */
  area?: string;
  itemDate?: string;
  title?: string;
  description?: string;
}

export interface AssistantResponse {
  draft: AssistantDraft;
  missing: string[];
  reply: string;
}

/** Reads plain words into an Ask form. It never looks at the desk. */
export const sendAssistantMessage = (text: string, draft: AssistantDraft) =>
  invokeFunction<AssistantResponse>('assistant', { text, draft }, "Sorry, I couldn't read that. Try again in a moment.");
