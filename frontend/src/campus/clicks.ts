/** One thing a click passed through, nearest first. `place` is a building code; the ground has none. */
export interface ClickHit {
  place: string | null;
}

/**
 * Which place a click belongs to, or null for none (the ground). While a
 * building is open, a click that also reaches it goes to it, even if a faded
 * place stands in front. Otherwise the nearest thing hit wins.
 */
export const placeForClick = (hits: ClickHit[], openCode: string | null): string | null => {
  if (openCode !== null && hits.some((hit) => hit.place === openCode)) return openCode;
  return hits[0]?.place ?? null;
};
