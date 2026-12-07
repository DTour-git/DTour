import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { isNetworkError } from '@dtour/shared';
import { reportError } from './monitoring';

/**
 * Fetch on mount, refetch when the screen regains focus; `refresh` powers pull-to-refresh.
 * `error` is the last load's failure (cleared by the next success): show it with <LoadError>.
 * `loaded` turns true after the first successful load, so a loader that returns null for a
 * missing row can be told apart from one still loading.
 */
export function useData<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });
  const first = useRef(true);

  const run = useCallback(async () => {
    try {
      setData(await loadRef.current());
      setError(null);
      setLoaded(true);
    } catch (e) {
      setError((e as Error).message);
      // Offline and timeouts are expected on phones; anything else (a broken query, a policy that
      // now refuses the read, a bug in the loader) only shows up in Sentry if we send it.
      if (!isNetworkError(e)) reportError(e);
    }
  }, []);

  useEffect(() => {
    run();
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps

  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      run();
    }, [run]),
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await run();
    setRefreshing(false);
  }, [run]);

  return { data, setData, error, loaded, refreshing, refresh, reload: run };
}
