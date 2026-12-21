import { useCallback, useEffect, useRef, useState } from 'react';
import { api, onDataChange } from '../lib/api';

export const LIVE_INTERVAL_MS = 5000;

/**
 * Re-runs `refresh` whenever:
 *  - one of `resources` is written to (from this tab or another tab), or
 *  - the window regains focus, or
 *  - every `interval` ms while the tab is visible (picks up changes from other clients).
 */
export const useLiveRefresh = (resources, refresh, interval = LIVE_INTERVAL_MS) => {
  const ref = useRef(refresh);
  ref.current = refresh;
  const key = [].concat(resources).join(',');

  useEffect(() => {
    const watched = key.split(',');
    const run = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') ref.current();
    };
    const off = onDataChange((resource) => {
      if (watched.includes(resource)) ref.current();
    });
    const timer = setInterval(run, interval);
    window.addEventListener('focus', run);
    return () => {
      off();
      clearInterval(timer);
      window.removeEventListener('focus', run);
    };
  }, [key, interval]);
};

/** Returns a setState wrapper that skips the update when the data is unchanged (avoids needless re-renders on polls). */
export const useStableSetter = (setState) => {
  const last = useRef(undefined);
  return useCallback((next) => {
    const serialized = JSON.stringify(next);
    if (serialized === last.current) return;
    last.current = serialized;
    setState(next);
  }, [setState]);
};

/** Fetches a json-server collection and keeps it live. */
export const useLiveCollection = (path, { initial = [], transform } = {}) => {
  const [data, setData] = useState(initial);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const setStable = useStableSetter(setData);
  const transformRef = useRef(transform);
  transformRef.current = transform;

  const refresh = useCallback(async () => {
    try {
      const result = await api.get(path);
      setStable(transformRef.current ? transformRef.current(result) : result);
      setError(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [path, setStable]);

  useEffect(() => { refresh(); }, [refresh]);
  useLiveRefresh(path.replace(/^\//, '').split(/[/?]/)[0], refresh);

  return { data, setData, loading, error, refresh };
};
