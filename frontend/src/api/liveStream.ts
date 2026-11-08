import api, { API_BASE_URL } from './axios';
import { getAccessToken } from './tokenStore';

export interface LiveEvent {
  event: string;
  data: unknown;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Parses one Server-Sent Events block ("event: x\ndata: {...}"). */
const parseBlock = (block: string): LiveEvent | null => {
  let event = 'message';
  const dataLines: string[] = [];
  for (const line of block.split('\n')) {
    if (line.startsWith('event:')) event = line.slice(6).trim();
    else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
  }
  if (dataLines.length === 0) return null;
  try {
    return { event, data: JSON.parse(dataLines.join('\n')) };
  } catch {
    return null;
  }
};

/**
 * Opens the live alert stream and keeps it open, reconnecting with backoff.
 * It uses fetch() rather than EventSource so the access token travels in the
 * Authorization header instead of the URL. Returns a function that closes it.
 */
export const openLiveStream = (onEvent: (event: LiveEvent) => void) => {
  let stopped = false;
  let controller: AbortController | null = null;
  let attempt = 0;

  const run = async () => {
    while (!stopped) {
      const token = getAccessToken();
      if (token) {
        controller = new AbortController();
        try {
          const res = await fetch(`${API_BASE_URL}/notifications/stream`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal,
          });
          if (res.status === 401) {
            // Any authed call runs the refresh interceptor for a new token.
            await api.get('/auth/me').catch(() => undefined);
          } else if (res.ok && res.body) {
            attempt = 0;
            const reader = res.body.getReader();
            const decoder = new TextDecoder();
            let buffer = '';
            for (;;) {
              const { value, done } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true }).replace(/\r/g, '');
              let boundary = buffer.indexOf('\n\n');
              while (boundary >= 0) {
                const parsed = parseBlock(buffer.slice(0, boundary));
                buffer = buffer.slice(boundary + 2);
                if (parsed) onEvent(parsed);
                boundary = buffer.indexOf('\n\n');
              }
            }
          }
        } catch {
          if (stopped) return;
        }
      }
      attempt += 1;
      await wait(Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5)));
    }
  };

  void run();
  return () => {
    stopped = true;
    controller?.abort();
  };
};
