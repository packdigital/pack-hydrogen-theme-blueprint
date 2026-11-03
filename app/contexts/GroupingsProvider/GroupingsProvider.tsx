import type {ReactNode} from 'react';
import {useCallback, useEffect, useMemo, useReducer, useRef} from 'react';

import type {Group} from '~/lib/types';
import {MAX_GROUPING_HANDLES} from '~/lib/constants';
import {useLocale} from '~/hooks/locale';
import {reportError} from '~/lib/utils/error.utils';

import {groupingsReducer} from './groupingsReducer';
import {Context} from './useGroupingsContext';

// Product items that mount together share one request
const BATCH_DELAY_MS = 25;
// A failed request is retried twice, 2s then 4s later
const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 2000;

/*
 * Product groupings, loaded on demand for the handles that product items ask
 * for, so no page has to load every grouping in the store
 */
export function GroupingsProvider({children}: {children: ReactNode}) {
  const {pathPrefix} = useLocale();
  const [state, dispatch] = useReducer(groupingsReducer, {
    groupings: [], // product groupings set in admin, as they load
    groupingIndexesMap: {}, // map of product handles to index in groupings array
  });
  const requested = useRef(new Set<string>());
  const pending = useRef(new Set<string>());
  const attempts = useRef(new Map<string, number>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushRef = useRef<() => Promise<void>>(async () => {});

  const schedule = useCallback(() => {
    if (pending.current.size && !timer.current) {
      timer.current = setTimeout(() => flushRef.current(), BATCH_DELAY_MS);
    }
  }, []);

  const flush = useCallback(async () => {
    timer.current = null;
    // Sorted, so the same handles always make the same request URL and share
    // its CDN cache entry, whatever order product items mounted in
    const handles = [...pending.current].sort();
    pending.current.clear();
    for (let i = 0; i < handles.length; i += MAX_GROUPING_HANDLES) {
      const batch = handles.slice(i, i + MAX_GROUPING_HANDLES);
      try {
        const searchParams = new URLSearchParams({handles: batch.join(',')});
        const response = await fetch(
          `${pathPrefix}/api/product-groupings?${searchParams}`,
        );
        if (!response.ok) throw new Error(`Status ${response.status}`);
        const {groupings} = (await response.json()) as {
          groupings: Record<string, Group | null>;
        };
        dispatch({type: 'ADD_GROUPINGS', payload: groupings});
      } catch (error) {
        reportError(error, {source: 'GroupingsProvider', handles: batch});
        const retry = batch.filter((handle) => {
          const attempt = (attempts.current.get(handle) ?? 0) + 1;
          attempts.current.set(handle, attempt);
          if (attempt < MAX_ATTEMPTS) return true;
          // Out of attempts: an item that mounts later may ask again
          attempts.current.delete(handle);
          requested.current.delete(handle);
          return false;
        });
        if (retry.length) {
          const attempt = attempts.current.get(retry[0]) ?? 1;
          setTimeout(() => {
            retry.forEach((handle) => pending.current.add(handle));
            schedule();
          }, RETRY_DELAY_MS * attempt);
        }
      }
    }
  }, [pathPrefix, schedule]);
  flushRef.current = flush;

  const requestGroupings = useCallback(
    (handles: string[]) => {
      handles.forEach((handle) => {
        if (!handle || requested.current.has(handle)) return;
        requested.current.add(handle);
        pending.current.add(handle);
      });
      schedule();
    },
    [schedule],
  );

  // React can disconnect effects without unmounting (e.g. when a Suspense
  // boundary re-suspends). Resume a batch that a disconnect cancelled
  useEffect(() => {
    schedule();
    return () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
  }, [schedule]);

  const value = useMemo(
    () => ({
      state,
      actions: {
        requestGroupings,
        setGroupingReady: (index: number, grouping: Group) =>
          dispatch({type: 'SET_GROUPING_READY', payload: {index, grouping}}),
      },
    }),
    [state, requestGroupings],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}
