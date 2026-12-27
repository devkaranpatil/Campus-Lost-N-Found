import { useCallback, useEffect, useRef, useState } from 'react';
import { getErrorMessage } from '../utils/getErrorMessage';

/**
 * Loads data when the component appears and whenever `key` changes. `reload`
 * keeps the current data on screen meanwhile, and always loads the current key,
 * even when called from a dialog opened before the key changed. Late answers
 * for an old key are dropped. If a reload fails, the data stays (someone may be
 * typing below it) and the problem is in `refreshError` instead of `error`.
 */
export const useLoad = <T>(load: () => Promise<T>, key: string = '') => {
  const [state, setState] = useState<{ key: string; data?: T; error: string }>({ key, error: '' });
  const latest = useRef({ load, key, run: 0 });
  latest.current.load = load;
  latest.current.key = key;

  const reload = useCallback(async () => {
    const run = (latest.current.run += 1);
    const { key } = latest.current;
    try {
      const data = await latest.current.load();
      if (run === latest.current.run) setState({ key, data, error: '' });
    } catch (err) {
      if (run === latest.current.run) {
        const error = getErrorMessage(err, 'Could not load this. Check your connection.');
        setState((current) => ({ key, data: current.key === key ? current.data : undefined, error }));
      }
    }
  }, []);

  useEffect(() => {
    const current = latest.current;
    void reload();
    return () => { current.run += 1; };
  }, [key, reload]);

  const fresh = state.key === key;
  const problem = fresh ? state.error : '';
  const hasData = fresh && state.data !== undefined;
  return { data: fresh ? state.data : undefined, error: hasData ? '' : problem, refreshError: hasData ? problem : '', loading: !fresh || (state.data === undefined && !state.error), reload };
};
