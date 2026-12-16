import { useCallback, useMemo, useSyncExternalStore } from 'react';

/**
 * createSearchParamsStore와 함께 쓰는 훅.
 * search 문자열 스냅숏을 URLSearchParams로 파싱해 반환한다.
 */
export function useSearchParams(store) {
  const search = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot
  );
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const push = useCallback(
    (mutate) => {
      store.push(mutate);
    },
    [store]
  );
  const replace = useCallback(
    (mutate) => {
      store.replace(mutate);
    },
    [store]
  );
  return { search, params, push, replace };
}
