const UNSET = Symbol('unset');

function defaultValidate() {
  return true;
}

function buildSnapshotFromRaw(raw, options) {
  const { fallback, parse, validate } = options;
  if (raw === null || raw === undefined) {
    return {
      value: fallback,
      status: { ok: true, source: 'fallback', raw: null },
    };
  }
  try {
    const parsed = parse(raw);
    if (!validate(parsed)) {
      return {
        value: fallback,
        status: { ok: false, error: 'ValidationError', source: 'invalid', raw },
      };
    }
    return {
      value: parsed,
      status: { ok: true, source: 'storage', raw },
    };
  } catch (err) {
    return {
      value: fallback,
      status: {
        ok: false,
        error: err && err.name ? err.name : 'ParseError',
        source: 'corrupt',
        raw,
      },
    };
  }
}

/**
 * localStorage 기반 영속 상태 store.
 * 손상 원문은 status.raw에 남기고 덮어쓰지 않는다 (설계 선택, 테스트로 고정).
 * getSnapshot은 raw 문자열이 같으면 같은 스냅샷 객체를 반환해 무한 렌더를 막는다.
 */
export function createStorageStore(storage, key, options = {}) {
  if (!storage || typeof storage.getItem !== 'function') {
    throw new TypeError('storage must provide getItem/setItem/removeItem');
  }
  if (typeof key !== 'string') {
    throw new TypeError('key must be a string');
  }
  const opts = {
    fallback: options.fallback,
    parse: options.parse || JSON.parse,
    serialize: options.serialize || JSON.stringify,
    validate: options.validate || defaultValidate,
  };
  const listeners = new Set();
  let cachedRaw = UNSET;
  let cachedSnapshot = null;
  let memorySnapshot = null;
  let usingMemory = false;
  let storageListening = false;

  function readRawFromStorage() {
    try {
      return storage.getItem(key);
    } catch {
      return null;
    }
  }

  function getSnapshotFromRaw(raw) {
    if (raw === cachedRaw && cachedSnapshot !== null) {
      return cachedSnapshot;
    }
    const snapshot = buildSnapshotFromRaw(raw, opts);
    cachedRaw = raw;
    cachedSnapshot = snapshot;
    return snapshot;
  }

  function getSnapshot() {
    if (usingMemory && memorySnapshot !== null) {
      return memorySnapshot;
    }
    return getSnapshotFromRaw(readRawFromStorage());
  }

  function getServerSnapshot() {
    return {
      value: opts.fallback,
      status: { ok: true, source: 'server', raw: null },
    };
  }

  function emit() {
    for (const listener of listeners) {
      listener();
    }
  }

  function set(nextValue) {
    const previous = getSnapshot();
    if (nextValue === undefined) {
      memorySnapshot = {
        value: opts.fallback,
        status: { ok: true, source: 'memory', raw: null },
      };
      usingMemory = true;
      try {
        storage.removeItem(key);
        cachedRaw = null;
        cachedSnapshot = memorySnapshot;
        memorySnapshot = {
          value: opts.fallback,
          status: { ok: true, source: 'removed', raw: null },
        };
      } catch (err) {
        memorySnapshot = {
          value: opts.fallback,
          status: {
            ok: false,
            error: err && err.name ? err.name : 'StorageError',
            source: 'write',
            raw: previous.status && previous.status.raw !== undefined ? previous.status.raw : null,
          },
        };
      }
      emit();
      return memorySnapshot.status;
    }
    let serialized;
    try {
      serialized = opts.serialize(nextValue);
    } catch (err) {
      memorySnapshot = {
        value: previous.value,
        status: {
          ok: false,
          error: err && err.name ? err.name : 'SerializeError',
          source: 'serialize',
          raw: previous.status ? previous.status.raw : null,
        },
      };
      usingMemory = true;
      emit();
      return memorySnapshot.status;
    }
    if (typeof serialized !== 'string') {
      memorySnapshot = {
        value: previous.value,
        status: {
          ok: false,
          error: 'SerializeError',
          source: 'serialize',
          raw: previous.status ? previous.status.raw : null,
        },
      };
      usingMemory = true;
      emit();
      return memorySnapshot.status;
    }
    memorySnapshot = {
      value: nextValue,
      status: { ok: true, source: 'memory', raw: serialized },
    };
    usingMemory = true;
    try {
      storage.setItem(key, serialized);
      cachedRaw = serialized;
      cachedSnapshot = {
        value: nextValue,
        status: { ok: true, source: 'storage', raw: serialized },
      };
      memorySnapshot = cachedSnapshot;
    } catch (err) {
      memorySnapshot = {
        value: nextValue,
        status: {
          ok: false,
          error: err && err.name ? err.name : 'StorageError',
          source: 'write',
          raw: previous.status ? previous.status.raw : null,
        },
      };
    }
    emit();
    return memorySnapshot.status;
  }

  function handleStorageEvent(event) {
    if (event.storageArea && event.storageArea !== storage) {
      return;
    }
    if (event.key !== key && event.key !== null) {
      return;
    }
    usingMemory = false;
    memorySnapshot = null;
    cachedRaw = UNSET;
    cachedSnapshot = null;
    emit();
  }

  function subscribe(listener) {
    listeners.add(listener);
    if (!storageListening && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('storage', handleStorageEvent);
      storageListening = true;
    }
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0 && storageListening && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('storage', handleStorageEvent);
        storageListening = false;
      }
    };
  }

  return {
    key,
    getSnapshot,
    getServerSnapshot,
    subscribe,
    set,
    getListenersSize() {
      return listeners.size;
    },
    isStorageListening() {
      return storageListening;
    },
  };
}
