import api from './axios';
import type { Item } from '../types/item';

export interface AssistantDraft {
  type?: 'LOST' | 'FOUND';
  category?: Item['category'];
  location?: Item['location'];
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

export const sendAssistantMessage = async (text: string, draft: AssistantDraft): Promise<AssistantResponse> => {
  const { data } = await api.post<AssistantResponse>('/assistant/message', { text, draft });
  return data;
};
