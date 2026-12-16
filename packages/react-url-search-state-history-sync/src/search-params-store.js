/**
 * URL 쿼리 문자열을 단일 소스로 두는 store.
 * getSnapshot은 location.search 문자열을 그대로 반환한다.
 * 문자열이므로 객체 스냅숏 참조 캐시 문제는 이 패키지의 핵심이 아니다.
 */
export function createSearchParamsStore(win) {
  if (!win || !win.history || !win.location) {
    throw new TypeError('window with history and location is required');
  }
  const listeners = new Set();
  let listening = false;

  function getSnapshot() {
    return win.location.search;
  }

  function getServerSnapshot() {
    return '';
  }

  function emit() {
    for (const listener of listeners) {
      listener();
    }
  }

  function handlePopstate() {
    emit();
  }

  function applyAndNavigate(method, mutate) {
    const url = new URL(win.location.href);
    const params = new URLSearchParams(url.search);
    if (typeof mutate === 'function') {
      mutate(params);
    }
    url.search = params.toString();
    const next = url.pathname + url.search + url.hash;
    win.history[method](win.history.state, '', next);
    emit();
  }

  function push(mutate) {
    applyAndNavigate('pushState', mutate);
  }

  function replace(mutate) {
    applyAndNavigate('replaceState', mutate);
  }

  function subscribe(listener) {
    listeners.add(listener);
    if (!listening && typeof win.addEventListener === 'function') {
      win.addEventListener('popstate', handlePopstate);
      listening = true;
    }
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0 && listening && typeof win.removeEventListener === 'function') {
        win.removeEventListener('popstate', handlePopstate);
        listening = false;
      }
    };
  }

  return {
    getSnapshot,
    getServerSnapshot,
    subscribe,
    push,
    replace,
    getListenersSize() {
      return listeners.size;
    },
    isPopstateListening() {
      return listening;
    },
  };
}
