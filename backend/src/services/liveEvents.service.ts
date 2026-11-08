import type { Response } from 'express';

/**
 * In-process registry of open Server-Sent Event streams, keyed by user id.
 * Good for a single backend instance; several instances would need a shared
 * pub/sub (e.g. Redis) instead.
 */
const subscribers = new Map<string, Set<Response>>();

export const addSubscriber = (userId: string, res: Response) => {
  const streams = subscribers.get(userId) ?? new Set<Response>();
  streams.add(res);
  subscribers.set(userId, streams);

  return () => {
    streams.delete(res);
    if (streams.size === 0) subscribers.delete(userId);
  };
};

/** Pushes one named event to every open stream of a user. */
export const publishToUser = (userId: string, event: string, data: unknown) => {
  const streams = subscribers.get(userId);
  if (!streams) return;
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of streams) res.write(payload);
};

export const subscriberCount = () =>
  [...subscribers.values()].reduce((sum, streams) => sum + streams.size, 0);
