import { embed, type serviceClient, toVector } from './clients.ts';

/** The text compared for both items and requests. Matches campus.service_items_to_embed. */
export const matchingText = (title: string, category: string, description: string) => `${title}. ${category}. ${description}`;

/** Reading text is heavy, and a worker that uses too much processing time is stopped. */
const BATCH = 2;

/**
 * Reads a few items the matching service hasn't seen yet and reopens requests
 * they match. `more` says whether to call again. The items are picked at
 * random, so one that keeps failing can't hold up the rest.
 */
export const matchWaitingItems = async (service: ReturnType<typeof serviceClient>) => {
  const { data, error } = await service.rpc('service_items_to_embed', { most: 20 });
  if (error) throw error;
  const waiting = (data ?? []) as { id: string; body: string }[];
  const batch = waiting.map((item) => ({ item, order: Math.random() })).sort((a, b) => a.order - b.order).slice(0, BATCH).map(({ item }) => item);
  let matched = 0;
  let reopened = 0;
  for (const item of batch) {
    try {
      const stored = await service.rpc('service_store_desk_embedding', { for_item: item.id, vec: toVector(await embed(item.body)) });
      if (stored.error) throw stored.error;
      matched += 1;
      reopened += Number(stored.data);
    } catch (problem) {
      console.error('Could not match item', item.id, problem);
    }
  }
  return { matched, reopened, failed: batch.length - matched, more: waiting.length > matched };
};
