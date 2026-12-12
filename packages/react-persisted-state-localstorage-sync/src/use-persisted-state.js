import { useCallback, useSyncExternalStore } from 'react';

/**
 * createStorageStore 결과와 함께 쓰는 영속 상태 훅.
 * 첫 렌더부터 getSnapshot(저장값 또는 fallback)을 사용한다.
 */
export function usePersistedState(store) {
  const snapshot = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot
  );
  const setValue = useCallback(
    (next) => {
      const resolved = typeof next === 'function' ? next(store.getSnapshot().value) : next;
      return store.set(resolved);
    },
    [store]
  );
  return [snapshot.value, setValue, snapshot.status];
}
