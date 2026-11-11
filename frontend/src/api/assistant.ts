import { ApiError, toItem, type ItemRow } from './supabase';
import { supabase } from './supabase';
import type { Item } from '../types/item';

export interface AssistantDraft {
  type?: 'LOST' | 'FOUND';
  category?: Item['category'];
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
  matches: Item[];
}

/** The assistant Edge Function: keyword parser + meaning-based search. */
export const sendAssistantMessage = async (text: string, draft: AssistantDraft): Promise<AssistantResponse> => {
  const { data, error } = await supabase.functions.invoke<{
    draft: AssistantDraft;
    missing: string[];
    reply: string;
    matches: Partial<ItemRow>[];
    error?: string;
  }>('assistant', { body: { text, draft } });
  if (error || !data) throw new ApiError(data?.error ?? "Sorry, I couldn't read that. Try again in a moment.");
  return {
    draft: data.draft,
    missing: data.missing,
    reply: data.reply,
    matches: data.matches.map((row) =>
      toItem({ reporter_id: '', reporter_name: '', description: '', contact_info: '', created_at: '', updated_at: '', ...row } as ItemRow)
    ),
  };
};
