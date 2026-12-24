import { embed, type serviceClient, toVector } from './clients.ts';

/** The text compared for both items and requests. Matches campus.service_items_to_embed. */
export const matchingText = (title: string, category: string, description: string) => `${title}. ${category}. ${description}`;

/**
 * Reads up to 10 items the matching service hasn't seen yet and reopens
 * requests they match. One failing item doesn't stop the others.
 */
export const matchWaitingItems = async (service: ReturnType<typeof serviceClient>) => {
  const { data: waiting, error } = await service.rpc('service_items_to_embed', { most: 10 });
  if (error) throw error;
  let matched = 0;
  let reopened = 0;
  for (const item of (waiting ?? []) as { id: string; body: string }[]) {
    try {
      const { data, error: failed } = await service.rpc('service_store_desk_embedding', { for_item: item.id, vec: toVector(await embed(item.body)) });
      if (failed) throw failed;
      matched += 1;
      reopened += Number(data);
    } catch (problem) {
      console.error('Could not match item', item.id, problem);
    }
  }
  return { matched, reopened, failed: (waiting ?? []).length - matched };
};
