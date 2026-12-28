process.env.NODE_ENV = 'development';

import { createElement, useEffect, useRef, useState } from 'react';

/**
 * 수동으로 진행하는 가짜 시계.
 * setTimeout / setInterval / clearTimeout / clearInterval / now / advance 제공.
 */
export function createFakeClock() {
  let currentTime = 0;
  let timers = [];
  let nextId = 1;

  function schedule(callback, ms, recurring) {
    const delay = Math.max(0, Number(ms) || 0);
    const id = nextId++;
    timers.push({
      id,
      callback,
      executeAt: currentTime + delay,
      interval: recurring ? delay : null,
      cancelled: false,
    });
    return id;
  }

  function clear(id) {
    const timer = timers.find((entry) => entry.id === id);
    if (timer) {
      timer.cancelled = true;
    }
  }

  return {
    setTimeout(callback, ms) {
      return schedule(callback, ms, false);
    },
    setInterval(callback, ms) {
      return schedule(callback, ms, true);
    },
    clearTimeout(id) {
      clear(id);
    },
    clearInterval(id) {
      clear(id);
    },
    now() {
      return currentTime;
    },
    advance(ms) {
      const targetTime = currentTime + Math.max(0, Number(ms) || 0);
      let guard = 0;
      while (guard++ < 100000) {
        const pending = timers.filter((entry) => !entry.cancelled && entry.executeAt <= targetTime);
        if (pending.length === 0) {
          break;
        }
        pending.sort((a, b) => {
          if (a.executeAt !== b.executeAt) {
            return a.executeAt - b.executeAt;
          }
          return a.id - b.id;
        });
        const timer = pending[0];
        const index = timers.indexOf(timer);
        if (index !== -1) {
          timers.splice(index, 1);
        }
        currentTime = timer.executeAt;
        if (timer.interval !== null && !timer.cancelled) {
          const nextAt = timer.executeAt + Math.max(1, timer.interval);
          timers.push({
            id: timer.id,
            callback: timer.callback,
            executeAt: nextAt,
            interval: timer.interval,
            cancelled: false,
          });
        }
        try {
          timer.callback();
        } catch (err) {
          timers = timers.filter((entry) => !entry.cancelled);
          currentTime = targetTime;
          throw err;
        }
      }
      currentTime = targetTime;
      timers = timers.filter((entry) => !entry.cancelled);
    },
    reset() {
      currentTime = 0;
      timers = [];
      nextId = 1;
    },
    pendingCount() {
      return timers.filter((entry) => !entry.cancelled && entry.executeAt > currentTime).length;
    },
  };
}

/**
 * 응답 순서를 수동으로 제어하는 가짜 fetch.
 * latencyMs / error / payload를 큐로 넣고, 시계와 함께 해석한다.
 */
export function createControllableFetch(clock, options = {}) {
  const stats = {
    totalRequests: 0,
    maxConcurrent: 0,
    inFlight: 0,
    requestsWhileHidden: 0,
    staleOverwrites: 0,
    setStateAfterUnmount: 0,
    requestLog: [],
    errorRetryDelays: [],
  };
  const scripted = Array.isArray(options.script) ? [...options.script] : [];
  const defaultLatency = options.defaultLatencyMs ?? 0;
  let sequence = 0;
  let lastAppliedSequence = 0;
  let mounted = true;
  let lastErrorAt = null;

  function isHidden() {
    if (typeof document === 'undefined') {
      return false;
    }
    return document.visibilityState === 'hidden';
  }

  function nextScript() {
    if (scripted.length > 0) {
      return scripted.shift();
    }
    return { latencyMs: defaultLatency, payload: { status: 'pending', value: sequence } };
  }

  async function fakeFetch(url, init = {}) {
    const requestId = ++sequence;
    const startedAt = clock.now();
    const signal = init.signal;
    stats.totalRequests += 1;
    stats.inFlight += 1;
    stats.maxConcurrent = Math.max(stats.maxConcurrent, stats.inFlight);
    if (isHidden()) {
      stats.requestsWhileHidden += 1;
    }
    const step = nextScript();
    const latencyMs = step.latencyMs ?? defaultLatency;
    const entry = {
      requestId,
      url,
      startedAt,
      latencyMs,
      hidden: isHidden(),
      aborted: false,
      settledAt: null,
      error: null,
      payload: null,
    };
    stats.requestLog.push(entry);

    return new Promise((resolve, reject) => {
      let settled = false;

      function onAbort() {
        if (settled) {
          return;
        }
        settled = true;
        entry.aborted = true;
        entry.settledAt = clock.now();
        stats.inFlight = Math.max(0, stats.inFlight - 1);
        const abortError = new Error('Aborted');
        abortError.name = 'AbortError';
        reject(abortError);
      }

      if (signal) {
        if (signal.aborted) {
          onAbort();
          return;
        }
        signal.addEventListener('abort', onAbort, { once: true });
      }

      clock.setTimeout(() => {
        if (settled) {
          return;
        }
        if (signal && signal.aborted) {
          onAbort();
          return;
        }
        settled = true;
        entry.settledAt = clock.now();
        stats.inFlight = Math.max(0, stats.inFlight - 1);
        if (step.error) {
          const err = step.error instanceof Error ? step.error : new Error(String(step.error));
          entry.error = err;
          if (lastErrorAt !== null) {
            stats.errorRetryDelays.push(startedAt - lastErrorAt);
          }
          lastErrorAt = startedAt;
          reject(err);
          return;
        }
        lastErrorAt = null;
        const payload = step.payload ?? { status: 'pending', value: requestId };
        entry.payload = payload;
        resolve(payload);
      }, latencyMs);
    });
  }

  fakeFetch.stats = stats;
  fakeFetch.markUnmounted = () => {
    mounted = false;
  };
  fakeFetch.markMounted = () => {
    mounted = true;
  };
  fakeFetch.isMounted = () => mounted;
  fakeFetch.trackApply = (requestId) => {
    if (!mounted) {
      stats.setStateAfterUnmount += 1;
    }
    if (requestId < lastAppliedSequence) {
      stats.staleOverwrites += 1;
    }
    if (requestId > lastAppliedSequence) {
      lastAppliedSequence = requestId;
    }
  };
  fakeFetch.getLastAppliedSequence = () => lastAppliedSequence;
  fakeFetch.enqueue = (step) => {
    scripted.push(step);
  };
  fakeFetch.resetStats = () => {
    stats.totalRequests = 0;
    stats.maxConcurrent = 0;
    stats.inFlight = 0;
    stats.requestsWhileHidden = 0;
    stats.staleOverwrites = 0;
    stats.setStateAfterUnmount = 0;
    stats.requestLog.length = 0;
    stats.errorRetryDelays.length = 0;
    sequence = 0;
    lastAppliedSequence = 0;
    lastErrorAt = null;
    mounted = true;
  };

  return fakeFetch;
}

/**
 * intervalMs 경계: 0·음수·NaN·Infinity는 거부(클램프하지 않음).
 * 양의 유한 숫자만 통과한다.
 */
function normalizeInterval(intervalMs) {
  const value = Number(intervalMs);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`intervalMs must be a positive finite number, got: ${intervalMs}`);
  }
  return value;
}

function readVisibilityState() {
  if (typeof document === 'undefined') {
    return 'visible';
  }
  return document.visibilityState || 'visible';
}

function statusView({ data, error, isPolling, attempt }) {
  return createElement(
    'div',
    { 'data-testid': 'polling-root' },
    createElement('span', { 'data-testid': 'data' }, data == null ? '' : JSON.stringify(data)),
    createElement('span', { 'data-testid': 'error' }, error ? String(error.message || error) : ''),
    createElement('span', { 'data-testid': 'is-polling' }, String(isPolling)),
    createElement('span', { 'data-testid': 'attempt' }, String(attempt))
  );
}

/**
 * 실패 설계 A: setInterval로 고정 주기 fetch. 응답마다 setState.
 * latency > interval이면 겹침·순서 역전·hidden 계속 폴링·백오프 없음·언마운트 후 setState 가능.
 */
export function NaiveIntervalPolling({
  fetcher,
  intervalMs = 1000,
  clock,
  onState,
  url = '/status',
}) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const observerRef = useRef(onState);
  observerRef.current = onState;
  const timers = clock ?? {
    setInterval,
    clearInterval,
  };

  useEffect(() => {
    const interval = normalizeInterval(intervalMs);
    if (typeof fetcher.markMounted === 'function') {
      fetcher.markMounted();
    }
    let requestSeq = 0;
    const tick = () => {
      const myId = ++requestSeq;
      setAttempt((value) => value + 1);
      Promise.resolve()
        .then(() => fetcher(url))
        .then((payload) => {
          if (typeof fetcher.trackApply === 'function') {
            fetcher.trackApply(myId);
          }
          setData(payload);
          setError(null);
          if (observerRef.current) {
            observerRef.current({ type: 'data', payload, requestId: myId });
          }
        })
        .catch((err) => {
          if (err && err.name === 'AbortError') {
            return;
          }
          if (typeof fetcher.trackApply === 'function') {
            fetcher.trackApply(myId);
          }
          setError(err);
          if (observerRef.current) {
            observerRef.current({ type: 'error', error: err, requestId: myId });
          }
        });
    };
    tick();
    const id = timers.setInterval(tick, interval);
    return () => {
      timers.clearInterval(id);
      if (typeof fetcher.markUnmounted === 'function') {
        fetcher.markUnmounted();
      }
    };
  }, [fetcher, intervalMs, clock, url]);

  useEffect(() => {
    if (observerRef.current) {
      observerRef.current({ type: 'snapshot', data, error, isPolling: true, attempt });
    }
  }, [data, error, attempt]);

  return statusView({ data, error, isPolling: true, attempt });
}

/**
 * 실패 설계 B: 이전 요청 settle 후에만 setTimeout으로 다음 요청.
 * 겹침/순서 역전은 없지만 hidden 폴링·고정 재시도·언마운트 후 늦은 응답 경로는 설계에 따라 남을 수 있음.
 * cancelled 플래그로 cleanup 후 setState는 막지만, observer 호출 여부는 테스트로 확인한다.
 */
export function ChainedTimeoutPolling({
  fetcher,
  intervalMs = 1000,
  clock,
  onState,
  url = '/status',
}) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const observerRef = useRef(onState);
  observerRef.current = onState;
  const timers = clock ?? {
    setTimeout,
    clearTimeout,
  };

  useEffect(() => {
    const interval = normalizeInterval(intervalMs);
    if (typeof fetcher.markMounted === 'function') {
      fetcher.markMounted();
    }
    let cancelled = false;
    let timeoutId = null;
    let requestSeq = 0;

    const scheduleNext = () => {
      if (cancelled) {
        return;
      }
      timeoutId = timers.setTimeout(run, interval);
    };

    const run = () => {
      if (cancelled) {
        return;
      }
      const myId = ++requestSeq;
      setAttempt((value) => value + 1);
      Promise.resolve()
        .then(() => fetcher(url))
        .then((payload) => {
          if (!cancelled) {
            if (typeof fetcher.trackApply === 'function') {
              fetcher.trackApply(myId);
            }
            setData(payload);
            setError(null);
            if (observerRef.current) {
              observerRef.current({ type: 'data', payload, requestId: myId, cancelled: false });
            }
          } else if (observerRef.current) {
            observerRef.current({ type: 'late', requestId: myId, payload });
          }
          scheduleNext();
        })
        .catch((err) => {
          if (err && err.name === 'AbortError') {
            scheduleNext();
            return;
          }
          if (!cancelled) {
            if (typeof fetcher.trackApply === 'function') {
              fetcher.trackApply(myId);
            }
            setError(err);
            if (observerRef.current) {
              observerRef.current({ type: 'error', error: err, requestId: myId, cancelled: false });
            }
          } else if (observerRef.current) {
            observerRef.current({ type: 'late', requestId: myId, error: err });
          }
          scheduleNext();
        });
    };

    run();

    return () => {
      cancelled = true;
      if (timeoutId !== null) {
        timers.clearTimeout(timeoutId);
      }
      if (typeof fetcher.markUnmounted === 'function') {
        fetcher.markUnmounted();
      }
    };
  }, [fetcher, intervalMs, clock, url]);

  useEffect(() => {
    if (observerRef.current) {
      observerRef.current({ type: 'snapshot', data, error, isPolling: true, attempt });
    }
  }, [data, error, attempt]);

  return statusView({ data, error, isPolling: true, attempt });
}

function computeBackoffDelay(attempt, baseMs, capMs) {
  const exp = Math.min(capMs, baseMs * 2 ** Math.max(0, attempt - 1));
  return exp;
}

/**
 * 성공 설계 C: chained timeout + AbortController + sequence id + visibility + capped backoff + stop.
 * 반환 상태: { data, error, isPolling, attempt }
 */
export function RobustPolling({
  fetcher,
  intervalMs = 1000,
  clock,
  onState,
  url = '/status',
  backoffBaseMs = 1000,
  backoffCapMs = 30000,
  shouldStop = null,
  getVisibilityState = readVisibilityState,
}) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [isPolling, setIsPolling] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const observerRef = useRef(onState);
  observerRef.current = onState;
  const shouldStopRef = useRef(shouldStop);
  shouldStopRef.current = shouldStop;
  const timers = clock ?? {
    setTimeout,
    clearTimeout,
  };

  useEffect(() => {
    const interval = normalizeInterval(intervalMs);
    if (typeof fetcher.markMounted === 'function') {
      fetcher.markMounted();
    }
    let cancelled = false;
    let timeoutId = null;
    let requestSeq = 0;
    let appliedSeq = 0;
    let consecutiveErrors = 0;
    let controller = null;
    let stopped = false;

    const clearTimer = () => {
      if (timeoutId !== null) {
        timers.clearTimeout(timeoutId);
        timeoutId = null;
      }
    };

    const emit = (event) => {
      if (observerRef.current) {
        observerRef.current(event);
      }
    };

    const scheduleAfter = (delayMs) => {
      clearTimer();
      if (cancelled || stopped) {
        return;
      }
      if (getVisibilityState() === 'hidden') {
        setIsPolling(false);
        emit({ type: 'paused', reason: 'hidden' });
        return;
      }
      setIsPolling(true);
      timeoutId = timers.setTimeout(run, delayMs);
    };

    const run = () => {
      if (cancelled || stopped) {
        return;
      }
      if (getVisibilityState() === 'hidden') {
        setIsPolling(false);
        emit({ type: 'paused', reason: 'hidden-before-run' });
        return;
      }
      const myId = ++requestSeq;
      if (controller) {
        controller.abort();
      }
      controller = typeof AbortController === 'function' ? new AbortController() : null;
      setAttempt((value) => value + 1);
      setIsPolling(true);
      Promise.resolve()
        .then(() => fetcher(url, controller ? { signal: controller.signal } : {}))
        .then((payload) => {
          if (cancelled) {
            return;
          }
          if (myId < appliedSeq) {
            emit({ type: 'discarded', requestId: myId });
            return;
          }
          appliedSeq = myId;
          if (typeof fetcher.trackApply === 'function') {
            fetcher.trackApply(myId);
          }
          consecutiveErrors = 0;
          setData(payload);
          setError(null);
          emit({ type: 'data', payload, requestId: myId });
          if (shouldStopRef.current && shouldStopRef.current(payload)) {
            stopped = true;
            setIsPolling(false);
            emit({ type: 'stopped', payload });
            return;
          }
          scheduleAfter(interval);
        })
        .catch((err) => {
          if (cancelled) {
            return;
          }
          if (err && err.name === 'AbortError') {
            emit({ type: 'aborted', requestId: myId });
            return;
          }
          if (myId < appliedSeq) {
            emit({ type: 'discarded-error', requestId: myId });
            return;
          }
          appliedSeq = myId;
          if (typeof fetcher.trackApply === 'function') {
            fetcher.trackApply(myId);
          }
          consecutiveErrors += 1;
          setError(err);
          emit({
            type: 'error',
            error: err,
            requestId: myId,
            consecutiveErrors,
            nextDelayMs: computeBackoffDelay(consecutiveErrors, backoffBaseMs, backoffCapMs),
          });
          const delay = computeBackoffDelay(consecutiveErrors, backoffBaseMs, backoffCapMs);
          scheduleAfter(delay);
        });
    };

    const onVisibility = () => {
      if (cancelled || stopped) {
        return;
      }
      const state = getVisibilityState();
      if (state === 'hidden') {
        clearTimer();
        if (controller) {
          controller.abort();
          controller = null;
        }
        setIsPolling(false);
        emit({ type: 'paused', reason: 'visibilitychange-hidden' });
        return;
      }
      clearTimer();
      setIsPolling(true);
      emit({ type: 'resume', reason: 'visibilitychange-visible' });
      run();
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility);
    }

    if (getVisibilityState() === 'hidden') {
      setIsPolling(false);
      emit({ type: 'paused', reason: 'hidden-at-mount' });
    } else {
      run();
    }

    return () => {
      cancelled = true;
      clearTimer();
      if (controller) {
        controller.abort();
        controller = null;
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
      if (typeof fetcher.markUnmounted === 'function') {
        fetcher.markUnmounted();
      }
    };
  }, [fetcher, intervalMs, clock, url, backoffBaseMs, backoffCapMs, getVisibilityState]);

  useEffect(() => {
    if (observerRef.current) {
      observerRef.current({ type: 'snapshot', data, error, isPolling, attempt });
    }
  }, [data, error, isPolling, attempt]);

  return statusView({ data, error, isPolling, attempt });
}

export function computeBackoffMs(consecutiveErrors, baseMs = 1000, capMs = 30000) {
  if (consecutiveErrors <= 0) {
    return 0;
  }
  return computeBackoffDelay(consecutiveErrors, baseMs, capMs);
}

export { normalizeInterval };
