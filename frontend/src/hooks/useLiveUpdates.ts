import { useEffect, useRef } from 'react';
import { useNotifications } from './useNotifications';
import type { LiveEvent } from '../context/notifications.context';

/** Runs `onEvent` for live alerts and messages, and once more when the tab is looked at again. */
export const useLiveUpdates = (onEvent: (event: LiveEvent | null) => void) => {
  const { subscribe } = useNotifications();
  const handler = useRef(onEvent);
  handler.current = onEvent;
  useEffect(() => subscribe((event) => handler.current(event)), [subscribe]);
  useEffect(() => {
    const onVisible = () => { if (!document.hidden) handler.current(null); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);
};
