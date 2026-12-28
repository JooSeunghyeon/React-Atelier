process.env.NODE_ENV = 'development';

import { createElement, act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import {
  createFakeClock,
  createControllableFetch,
  NaiveIntervalPolling,
  ChainedTimeoutPolling,
  RobustPolling,
  computeBackoffMs,
  normalizeInterval,
} from './polling.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let results = [];
let failed = 0;

function assert(condition, message) {
  if (!condition) {
    console.error(`FAIL: ${message}`);
    results.push(`FAIL: ${message}`);
    failed += 1;
  } else {
    console.log(`PASS: ${message}`);
    results.push(`PASS: ${message}`);
  }
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    console.error(`FAIL: ${message}`);
    console.error(`   Expected: ${expected}`);
    console.error(`   Actual: ${actual}`);
    results.push(`FAIL: ${message} (expected: ${expected}, actual: ${actual})`);
    failed += 1;
  } else {
    console.log(`PASS: ${message}`);
    results.push(`PASS: ${message}`);
  }
}

function setupDom() {
  const dom = new JSDOM('<!DOCTYPE html><html><body><div id="root"></div></body></html>', {
    url: 'http://localhost/',
    pretendToBeVisual: true,
  });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  Object.defineProperty(globalThis, 'navigator', {
    value: dom.window.navigator,
    writable: true,
    configurable: true,
  });
  Object.defineProperty(dom.window.document, 'visibilityState', {
    configurable: true,
    writable: true,
    value: 'visible',
  });
  return dom;
}

async function setVisibility(state) {
  await act(async () => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      writable: true,
      value: state,
    });
    document.dispatchEvent(new document.defaultView.Event('visibilitychange'));
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function flushMicrotasks() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function mount(element) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(element);
  });
  return {
    container,
    root,
    async unmount() {
      await act(async () => {
        root.unmount();
      });
      if (container.parentNode) {
        container.parentNode.removeChild(container);
      }
    },
  };
}

function text(container, testId) {
  return container.querySelector(`[data-testid="${testId}"]`).textContent;
}

async function advance(clock, ms) {
  await act(async () => {
    clock.advance(ms);
    await Promise.resolve();
    await Promise.resolve();
  });
}

// --- unit helpers ---

function testNormalizeInterval() {
  console.log('\n1. normalizeInterval 경계 (0·음수는 거부, 클램프 없음)');
  assertEqual(normalizeInterval(1000), 1000, '양수 interval 통과');
  let thrown = null;
  try {
    normalizeInterval(0);
  } catch (err) {
    thrown = err;
  }
  assert(thrown instanceof Error, 'interval 0은 reject');
  thrown = null;
  try {
    normalizeInterval(-1);
  } catch (err) {
    thrown = err;
  }
  assert(thrown instanceof Error, '음수 interval은 reject');
  thrown = null;
  try {
    normalizeInterval(Number.NaN);
  } catch (err) {
    thrown = err;
  }
  assert(thrown instanceof Error, 'NaN interval은 reject');
}

function testBackoffSchedule() {
  console.log('\n2. computeBackoffMs 스케줄');
  assertEqual(computeBackoffMs(0), 0, '에러 0회면 0');
  assertEqual(computeBackoffMs(1, 1000, 30000), 1000, '1회: 1000');
  assertEqual(computeBackoffMs(2, 1000, 30000), 2000, '2회: 2000');
  assertEqual(computeBackoffMs(3, 1000, 30000), 4000, '3회: 4000');
  assertEqual(computeBackoffMs(4, 1000, 30000), 8000, '4회: 8000');
  assertEqual(computeBackoffMs(5, 1000, 30000), 16000, '5회: 16000');
  assertEqual(computeBackoffMs(6, 1000, 30000), 30000, '6회: cap 30000');
  assertEqual(computeBackoffMs(10, 1000, 30000), 30000, '이후에도 cap 유지');
}

function testFakeClockInterval() {
  console.log('\n3. fake clock setInterval');
  const clock = createFakeClock();
  const stamps = [];
  clock.setInterval(() => stamps.push(clock.now()), 1000);
  clock.advance(3500);
  assertEqual(stamps.length, 3, '3.5초 동안 interval 3회');
  assertEqual(stamps[0], 1000, '첫 tick=1000');
  assertEqual(stamps[2], 3000, '셋째 tick=3000');
}

// --- Design A ---

async function testAOverlap() {
  console.log('\n4. A: latency > interval → 요청 겹침');
  setupDom();
  const clock = createFakeClock();
  const fetcher = createControllableFetch(clock, {
    script: [
      { latencyMs: 2500, payload: { status: 'slow', n: 1 } },
      { latencyMs: 2500, payload: { status: 'slow', n: 2 } },
      { latencyMs: 2500, payload: { status: 'slow', n: 3 } },
    ],
  });
  const mounted = await mount(
    createElement(NaiveIntervalPolling, { fetcher, intervalMs: 1000, clock })
  );
  await advance(clock, 0);
  await advance(clock, 1000);
  await advance(clock, 1000);
  assert(fetcher.stats.maxConcurrent > 1, `A maxConcurrent > 1 (실제=${fetcher.stats.maxConcurrent})`);
  assertEqual(fetcher.stats.inFlight, 3, 'A 2초 시점에 in-flight 3');
  await mounted.unmount();
}

async function testAOutOfOrder() {
  console.log('\n5. A: 느린 응답이 최신 상태를 덮어씀');
  setupDom();
  const clock = createFakeClock();
  const fetcher = createControllableFetch(clock, {
    script: [
      { latencyMs: 2500, payload: { status: 'old', n: 1 } },
      { latencyMs: 300, payload: { status: 'new', n: 2 } },
    ],
  });
  const events = [];
  const mounted = await mount(
    createElement(NaiveIntervalPolling, {
      fetcher,
      intervalMs: 1000,
      clock,
      onState: (e) => events.push(e),
    })
  );
  await advance(clock, 0);
  await advance(clock, 1000);
  await advance(clock, 300);
  assertEqual(text(mounted.container, 'data'), JSON.stringify({ status: 'new', n: 2 }), '빠른 2번 응답 반영');
  await advance(clock, 1200);
  assertEqual(text(mounted.container, 'data'), JSON.stringify({ status: 'old', n: 1 }), '느린 1번이 덮어씀');
  assert(fetcher.stats.staleOverwrites >= 1, `A staleOverwrites >= 1 (실제=${fetcher.stats.staleOverwrites})`);
  await mounted.unmount();
}

async function testAHiddenPolling() {
  console.log('\n6. A: hidden에서도 폴링 계속');
  setupDom();
  const clock = createFakeClock();
  const fetcher = createControllableFetch(clock, { defaultLatencyMs: 50 });
  const mounted = await mount(
    createElement(NaiveIntervalPolling, { fetcher, intervalMs: 1000, clock })
  );
  await advance(clock, 50);
  const before = fetcher.stats.totalRequests;
  await setVisibility('hidden');
  await advance(clock, 3000);
  assert(fetcher.stats.requestsWhileHidden >= 2, `A hidden 중 요청 >= 2 (실제=${fetcher.stats.requestsWhileHidden})`);
  assert(fetcher.stats.totalRequests > before, 'A hidden 이후 totalRequests 증가');
  await mounted.unmount();
}

async function testANoBackoff() {
  console.log('\n7. A: 에러 시 동일 interval로 재시도');
  setupDom();
  const clock = createFakeClock();
  const fetcher = createControllableFetch(clock, {
    script: [
      { latencyMs: 50, error: new Error('e1') },
      { latencyMs: 50, error: new Error('e2') },
      { latencyMs: 50, error: new Error('e3') },
      { latencyMs: 50, payload: { status: 'ok' } },
    ],
  });
  const starts = [];
  const original = fetcher;
  const wrapped = async (...args) => {
    starts.push(clock.now());
    return original(...args);
  };
  Object.assign(wrapped, original);
  const mounted = await mount(
    createElement(NaiveIntervalPolling, { fetcher: wrapped, intervalMs: 1000, clock })
  );
  await advance(clock, 1000);
  await advance(clock, 1000);
  assertEqual(starts[1] - starts[0], 1000, 'A 에러 재시도 간격 1000');
  assertEqual(starts[2] - starts[1], 1000, 'A 연속 에러도 간격 1000');
  await mounted.unmount();
}

async function testASetStateAfterUnmount() {
  console.log('\n8. A: 언마운트 후 늦은 응답이 setState/observer 호출');
  setupDom();
  const clock = createFakeClock();
  const fetcher = createControllableFetch(clock, {
    script: [{ latencyMs: 2000, payload: { status: 'late' } }],
  });
  const events = [];
  const mounted = await mount(
    createElement(NaiveIntervalPolling, {
      fetcher,
      intervalMs: 5000,
      clock,
      onState: (e) => {
        if (!fetcher.isMounted()) {
          events.push(e);
        }
      },
    })
  );
  await advance(clock, 0);
  await mounted.unmount();
  await advance(clock, 2000);
  assert(fetcher.stats.setStateAfterUnmount >= 1, `A setState-after-unmount >= 1 (실제=${fetcher.stats.setStateAfterUnmount})`);
  assert(events.some((e) => e.type === 'data'), 'A 언마운트 후 observer data 이벤트');
}

async function testALatencyEqualsInterval() {
  console.log('\n9. A: latency === interval 경계');
  setupDom();
  const clock = createFakeClock();
  const fetcher = createControllableFetch(clock, {
    script: [
      { latencyMs: 1000, payload: { n: 1 } },
      { latencyMs: 1000, payload: { n: 2 } },
    ],
  });
  const mounted = await mount(
    createElement(NaiveIntervalPolling, { fetcher, intervalMs: 1000, clock })
  );
  await advance(clock, 0);
  await advance(clock, 1000);
  // 동일 시각에 settle(timeout)과 interval tick이 겹치면 id 순으로 settle이 먼저라
  // 이 경계에서는 maxConcurrent가 1이 될 수 있다. latency > interval일 때 겹침이 확실하다.
  assertEqual(fetcher.stats.maxConcurrent, 1, 'A latency=interval: 동일 tick에서 settle 우선 → maxConcurrent=1');
  await advance(clock, 1000);
  assertEqual(text(mounted.container, 'data'), JSON.stringify({ n: 2 }), 'A 두 번째 응답 반영');
  await mounted.unmount();
}

// --- Design B ---

async function testBNoOverlap() {
  console.log('\n10. B: 요청 겹침 없음 (max in-flight 1)');
  setupDom();
  const clock = createFakeClock();
  const fetcher = createControllableFetch(clock, {
    script: [
      { latencyMs: 2500, payload: { n: 1 } },
      { latencyMs: 2500, payload: { n: 2 } },
      { latencyMs: 300, payload: { n: 3 } },
    ],
  });
  const mounted = await mount(
    createElement(ChainedTimeoutPolling, { fetcher, intervalMs: 1000, clock })
  );
  await advance(clock, 0);
  await advance(clock, 1000);
  await advance(clock, 1000);
  assertEqual(fetcher.stats.maxConcurrent, 1, 'B maxConcurrent === 1');
  assertEqual(fetcher.stats.inFlight, 1, 'B 진행 중 in-flight 1');
  await advance(clock, 500);
  await advance(clock, 1000);
  await advance(clock, 2500);
  await advance(clock, 1000);
  await advance(clock, 300);
  assertEqual(fetcher.stats.maxConcurrent, 1, 'B 전 구간 maxConcurrent 1 유지');
  assertEqual(fetcher.stats.staleOverwrites, 0, 'B stale overwrite 없음');
  await mounted.unmount();
}

async function testBStillPollsWhenHidden() {
  console.log('\n11. B: hidden에서도 폴링');
  setupDom();
  const clock = createFakeClock();
  const fetcher = createControllableFetch(clock, { defaultLatencyMs: 50 });
  const mounted = await mount(
    createElement(ChainedTimeoutPolling, { fetcher, intervalMs: 1000, clock })
  );
  await advance(clock, 50);
  await setVisibility('hidden');
  await advance(clock, 50);
  await advance(clock, 1000);
  await advance(clock, 50);
  await advance(clock, 1000);
  await advance(clock, 50);
  assert(fetcher.stats.requestsWhileHidden >= 2, `B hidden 요청 >= 2 (실제=${fetcher.stats.requestsWhileHidden})`);
  await mounted.unmount();
}

async function testBFixedErrorRetry() {
  console.log('\n12. B: 에러도 고정 interval 재시도');
  setupDom();
  const clock = createFakeClock();
  const starts = [];
  const base = createControllableFetch(clock, {
    script: [
      { latencyMs: 100, error: new Error('e1') },
      { latencyMs: 100, error: new Error('e2') },
      { latencyMs: 100, payload: { ok: true } },
    ],
  });
  const fetcher = async (...args) => {
    starts.push(clock.now());
    return base(...args);
  };
  Object.assign(fetcher, base);
  const mounted = await mount(
    createElement(ChainedTimeoutPolling, { fetcher, intervalMs: 1000, clock })
  );
  await advance(clock, 100);
  await advance(clock, 1000);
  await advance(clock, 100);
  await advance(clock, 1000);
  await advance(clock, 100);
  assertEqual(starts[1] - starts[0], 1100, 'B 에러 후 settle+interval (100+1000)');
  assertEqual(starts[2] - starts[1], 1100, 'B 연속 에러도 동일 간격');
  await mounted.unmount();
}

async function testBUnmountCancelsSetState() {
  console.log('\n13. B: 언마운트 후 setState는 cancelled로 차단, late 이벤트는 관찰');
  setupDom();
  const clock = createFakeClock();
  const fetcher = createControllableFetch(clock, {
    script: [{ latencyMs: 2000, payload: { status: 'late' } }],
  });
  const late = [];
  const mounted = await mount(
    createElement(ChainedTimeoutPolling, {
      fetcher,
      intervalMs: 5000,
      clock,
      onState: (e) => {
        if (e.type === 'late') {
          late.push(e);
        }
      },
    })
  );
  await advance(clock, 0);
  await mounted.unmount();
  await advance(clock, 2000);
  assertEqual(fetcher.stats.setStateAfterUnmount, 0, 'B setState-after-unmount 0 (cancelled 가드)');
  assertEqual(late.length, 1, 'B 언마운트 후 late observer 1회');
}

async function testBIntervalChangeRestarts() {
  console.log('\n14. B: interval 변경 시 effect 재실행');
  setupDom();
  const clock = createFakeClock();
  const fetcher = createControllableFetch(clock, { defaultLatencyMs: 50 });
  function Harness({ intervalMs }) {
    return createElement(ChainedTimeoutPolling, { fetcher, intervalMs, clock });
  }
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(createElement(Harness, { intervalMs: 1000 }));
  });
  await advance(clock, 50);
  const mid = fetcher.stats.totalRequests;
  await act(async () => {
    root.render(createElement(Harness, { intervalMs: 500 }));
  });
  await advance(clock, 50);
  assert(fetcher.stats.totalRequests > mid, 'B interval 변경 후 새 요청 시작');
  await act(async () => {
    root.unmount();
  });
}

// --- Design C ---

async function testCNoOverlapAndNoStale() {
  console.log('\n15. C: 겹침 없음 + stale overwrite 없음');
  setupDom();
  const clock = createFakeClock();
  const fetcher = createControllableFetch(clock, {
    script: [
      { latencyMs: 2500, payload: { n: 1 } },
      { latencyMs: 300, payload: { n: 2 } },
      { latencyMs: 300, payload: { n: 3 } },
    ],
  });
  const mounted = await mount(
    createElement(RobustPolling, { fetcher, intervalMs: 1000, clock })
  );
  await advance(clock, 0);
  await advance(clock, 1000);
  await advance(clock, 1500);
  await advance(clock, 1000);
  await advance(clock, 300);
  await advance(clock, 1000);
  await advance(clock, 300);
  assertEqual(fetcher.stats.maxConcurrent, 1, 'C maxConcurrent 1');
  assertEqual(fetcher.stats.staleOverwrites, 0, 'C staleOverwrites 0');
  assertEqual(text(mounted.container, 'data'), JSON.stringify({ n: 3 }), 'C 최종 data=n3');
  await mounted.unmount();
}

async function testCVisibilityPauseResume() {
  console.log('\n16. C: hidden이면 스케줄 중지, visible면 즉시 1회');
  setupDom();
  const clock = createFakeClock();
  const fetcher = createControllableFetch(clock, { defaultLatencyMs: 50 });
  const events = [];
  const mounted = await mount(
    createElement(RobustPolling, {
      fetcher,
      intervalMs: 1000,
      clock,
      onState: (e) => events.push(e),
    })
  );
  await advance(clock, 50);
  const afterFirst = fetcher.stats.totalRequests;
  await setVisibility('hidden');
  await advance(clock, 5000);
  assertEqual(fetcher.stats.requestsWhileHidden, 0, 'C hidden 중 신규 요청 0');
  assertEqual(fetcher.stats.totalRequests, afterFirst, 'C hidden 동안 total 증가 없음');
  assertEqual(text(mounted.container, 'is-polling'), 'false', 'C hidden 시 isPolling=false');
  await setVisibility('visible');
  await advance(clock, 50);
  assertEqual(fetcher.stats.totalRequests, afterFirst + 1, 'C visible 복귀 시 즉시 1회');
  assert(events.some((e) => e.type === 'resume'), 'C resume 이벤트');
  await mounted.unmount();
}

async function testCHiddenAtMount() {
  console.log('\n17. C: 마운트 시 hidden이면 즉시 폴링 안 함');
  setupDom();
  await setVisibility('hidden');
  const clock = createFakeClock();
  const fetcher = createControllableFetch(clock, { defaultLatencyMs: 50 });
  const mounted = await mount(
    createElement(RobustPolling, { fetcher, intervalMs: 1000, clock })
  );
  await advance(clock, 2000);
  assertEqual(fetcher.stats.totalRequests, 0, 'C hidden-at-mount 요청 0');
  assertEqual(text(mounted.container, 'is-polling'), 'false', 'C hidden-at-mount isPolling=false');
  await setVisibility('visible');
  await advance(clock, 50);
  assertEqual(fetcher.stats.totalRequests, 1, 'C 이후 visible에서 1회');
  await mounted.unmount();
}

async function testCBackoffAndReset() {
  console.log('\n18. C: 연속 에러 백오프 + 성공 시 리셋');
  setupDom();
  const clock = createFakeClock();
  const starts = [];
  const base = createControllableFetch(clock, {
    script: [
      { latencyMs: 100, error: new Error('e1') },
      { latencyMs: 100, error: new Error('e2') },
      { latencyMs: 100, error: new Error('e3') },
      { latencyMs: 100, payload: { status: 'ok' } },
      { latencyMs: 100, error: new Error('e4') },
    ],
  });
  const fetcher = async (...args) => {
    starts.push(clock.now());
    return base(...args);
  };
  Object.assign(fetcher, base);
  const events = [];
  const mounted = await mount(
    createElement(RobustPolling, {
      fetcher,
      intervalMs: 1000,
      clock,
      backoffBaseMs: 1000,
      backoffCapMs: 30000,
      onState: (e) => events.push(e),
    })
  );
  await advance(clock, 100);
  await advance(clock, 1000);
  await advance(clock, 100);
  await advance(clock, 2000);
  await advance(clock, 100);
  await advance(clock, 4000);
  await advance(clock, 100);
  assertEqual(starts[1] - starts[0], 1100, 'C 1차 백오프 1000 (+latency 100)');
  assertEqual(starts[2] - starts[1], 2100, 'C 2차 백오프 2000');
  assertEqual(starts[3] - starts[2], 4100, 'C 3차 백오프 4000');
  await advance(clock, 1000);
  await advance(clock, 100);
  assertEqual(starts[4] - starts[3], 1100, 'C 성공 후 interval 1000으로 리셋된 다음 에러');
  const errorEvents = events.filter((e) => e.type === 'error');
  assertEqual(errorEvents[0].nextDelayMs, 1000, 'C error event nextDelay 1000');
  assertEqual(errorEvents[1].nextDelayMs, 2000, 'C error event nextDelay 2000');
  assertEqual(errorEvents[2].nextDelayMs, 4000, 'C error event nextDelay 4000');
  await mounted.unmount();
}

async function testCBackoffCap() {
  console.log('\n19. C: 백오프 cap 30000');
  setupDom();
  const clock = createFakeClock();
  const starts = [];
  const script = [];
  for (let i = 0; i < 8; i += 1) {
    script.push({ latencyMs: 0, error: new Error(`e${i + 1}`) });
  }
  const base = createControllableFetch(clock, { script });
  const fetcher = async (...args) => {
    starts.push(clock.now());
    return base(...args);
  };
  Object.assign(fetcher, base);
  const mounted = await mount(
    createElement(RobustPolling, {
      fetcher,
      intervalMs: 1000,
      clock,
      backoffBaseMs: 1000,
      backoffCapMs: 30000,
    })
  );
  // errors 1..6 delays: 1k,2k,4k,8k,16k,30k then stay 30k
  const delays = [1000, 2000, 4000, 8000, 16000, 30000, 30000];
  for (const delay of delays) {
    await advance(clock, 0);
    await advance(clock, delay);
  }
  assertEqual(starts.length >= 7, true, `C 요청 7회 이상 (실제=${starts.length})`);
  const lastGap = starts[6] - starts[5];
  assertEqual(lastGap, 30000, 'C 6→7 간격 cap 30000');
  await mounted.unmount();
}

async function testCStopCondition() {
  console.log('\n20. C: stop 조건 status===done');
  setupDom();
  const clock = createFakeClock();
  const fetcher = createControllableFetch(clock, {
    script: [
      { latencyMs: 50, payload: { status: 'running' } },
      { latencyMs: 50, payload: { status: 'done' } },
      { latencyMs: 50, payload: { status: 'should-not-run' } },
    ],
  });
  const events = [];
  const mounted = await mount(
    createElement(RobustPolling, {
      fetcher,
      intervalMs: 1000,
      clock,
      shouldStop: (payload) => payload.status === 'done',
      onState: (e) => events.push(e),
    })
  );
  await advance(clock, 50);
  await advance(clock, 1000);
  await advance(clock, 50);
  await advance(clock, 5000);
  assertEqual(fetcher.stats.totalRequests, 2, 'C stop 후 추가 요청 없음');
  assertEqual(text(mounted.container, 'is-polling'), 'false', 'C stop 후 isPolling=false');
  assert(events.some((e) => e.type === 'stopped'), 'C stopped 이벤트');
  await mounted.unmount();
}

async function testCAbortOnUnmount() {
  console.log('\n21. C: 언마운트 시 AbortController로 진행 중 요청 중단, setState 없음');
  setupDom();
  const clock = createFakeClock();
  const fetcher = createControllableFetch(clock, {
    script: [{ latencyMs: 5000, payload: { status: 'late' } }],
  });
  const lateData = [];
  const mounted = await mount(
    createElement(RobustPolling, {
      fetcher,
      intervalMs: 1000,
      clock,
      onState: (e) => {
        if (e.type === 'data' && !fetcher.isMounted()) {
          lateData.push(e);
        }
      },
    })
  );
  await advance(clock, 0);
  await mounted.unmount();
  await advance(clock, 5000);
  assertEqual(lateData.length, 0, 'C 언마운트 후 data 이벤트 없음');
  assertEqual(fetcher.stats.setStateAfterUnmount, 0, 'C setState-after-unmount 0');
  assert(
    fetcher.stats.requestLog.some((r) => r.aborted),
    'C 진행 중 요청 aborted'
  );
}

async function testCParamChangeAbortsOld() {
  console.log('\n22. C: url/param 변경 중 이전 요청 abort');
  setupDom();
  const clock = createFakeClock();
  const fetcher = createControllableFetch(clock, {
    script: [
      { latencyMs: 3000, payload: { url: 'old' } },
      { latencyMs: 100, payload: { url: 'new' } },
    ],
  });
  function Harness({ url }) {
    return createElement(RobustPolling, { fetcher, intervalMs: 1000, clock, url });
  }
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(createElement(Harness, { url: '/old' }));
  });
  await advance(clock, 0);
  await act(async () => {
    root.render(createElement(Harness, { url: '/new' }));
  });
  await advance(clock, 100);
  assert(
    fetcher.stats.requestLog.some((r) => r.aborted),
    'C param 변경으로 이전 요청 abort'
  );
  assertEqual(text(container, 'data'), JSON.stringify({ url: 'new' }), 'C 새 url 응답만 반영');
  await act(async () => {
    root.unmount();
  });
}

async function testCQuickVisibilityToggle() {
  console.log('\n23. C: visible→hidden→visible 빠른 토글 시 이중 폴링 없음');
  setupDom();
  const clock = createFakeClock();
  const fetcher = createControllableFetch(clock, { defaultLatencyMs: 200 });
  const mounted = await mount(
    createElement(RobustPolling, { fetcher, intervalMs: 1000, clock })
  );
  await advance(clock, 0);
  const before = fetcher.stats.totalRequests;
  await setVisibility('hidden');
  await setVisibility('visible');
  await setVisibility('hidden');
  await setVisibility('visible');
  await advance(clock, 0);
  // resume runs immediately each visible; aborted in-flight may count as requests
  const afterToggle = fetcher.stats.totalRequests;
  assert(afterToggle - before <= 2, `C 빠른 토글 후 과도한 중복 없음 (증가=${afterToggle - before})`);
  assertEqual(fetcher.stats.maxConcurrent, 1, 'C 토글 중에도 maxConcurrent 1');
  await advance(clock, 200);
  await mounted.unmount();
}

async function testCExposesApi() {
  console.log('\n24. C: {data,error,isPolling,attempt} 노출');
  setupDom();
  const clock = createFakeClock();
  const fetcher = createControllableFetch(clock, {
    script: [
      { latencyMs: 50, error: new Error('boom') },
      { latencyMs: 50, payload: { status: 'ok' } },
    ],
  });
  const mounted = await mount(
    createElement(RobustPolling, { fetcher, intervalMs: 1000, clock, backoffBaseMs: 500 })
  );
  await advance(clock, 50);
  assertEqual(text(mounted.container, 'error'), 'boom', 'C error 노출');
  assertEqual(text(mounted.container, 'attempt'), '1', 'C attempt=1');
  await advance(clock, 500);
  await advance(clock, 50);
  assertEqual(text(mounted.container, 'data'), JSON.stringify({ status: 'ok' }), 'C data 노출');
  assertEqual(text(mounted.container, 'error'), '', 'C 성공 후 error 클리어');
  assertEqual(text(mounted.container, 'is-polling'), 'true', 'C isPolling true');
  assert(Number(text(mounted.container, 'attempt')) >= 2, 'C attempt 증가');
  await mounted.unmount();
}

async function testCNegativeIntervalRejected() {
  console.log('\n25. C: 음수 interval 거부 (컴포넌트 마운트 시 throw)');
  setupDom();
  const clock = createFakeClock();
  const fetcher = createControllableFetch(clock, { defaultLatencyMs: 10 });
  let thrown = null;
  const prev = console.error;
  console.error = () => {};
  try {
    await mount(createElement(RobustPolling, { fetcher, intervalMs: -5, clock }));
  } catch (err) {
    thrown = err;
  }
  console.error = prev;
  assert(thrown instanceof Error || String(thrown).includes('interval'), 'C 음수 interval 거부 관찰');
}

async function testAZeroIntervalRejected() {
  console.log('\n26. A: interval 0 거부 (클램프 아님)');
  setupDom();
  const clock = createFakeClock();
  const fetcher = createControllableFetch(clock, { defaultLatencyMs: 10 });
  let thrown = null;
  const prev = console.error;
  console.error = () => {};
  try {
    await mount(createElement(NaiveIntervalPolling, { fetcher, intervalMs: 0, clock }));
  } catch (err) {
    thrown = err;
  }
  console.error = prev;
  assert(thrown instanceof Error, 'A interval 0 reject');
}

async function testDemoScenarioMetrics() {
  console.log('\n27. 데모 시나리오 메트릭 스모크 (A/B/C)');
  setupDom();
  async function runDesign(Design, extra = {}) {
    const clock = createFakeClock();
    const fetcher = createControllableFetch(clock, {
      script: [
        { latencyMs: 2500, payload: { n: 1 } },
        { latencyMs: 300, payload: { n: 2 } },
        { latencyMs: 300, payload: { n: 3 } },
        { latencyMs: 100, error: new Error('e1') },
        { latencyMs: 100, error: new Error('e2') },
        { latencyMs: 100, error: new Error('e3') },
        { latencyMs: 200, payload: { n: 7 } },
        { latencyMs: 200, payload: { n: 8 } },
        { latencyMs: 200, payload: { n: 9 } },
        { latencyMs: 200, payload: { n: 10 } },
      ],
      defaultLatencyMs: 200,
    });
    const mounted = await mount(
      createElement(Design, { fetcher, intervalMs: 1000, clock, backoffBaseMs: 1000, backoffCapMs: 30000, ...extra })
    );
    await advance(clock, 0);
    await advance(clock, 2500);
    await setVisibility('hidden');
    await advance(clock, 2000);
    await setVisibility('visible');
    await advance(clock, 5500);
    const stats = { ...fetcher.stats, requestLog: [...fetcher.stats.requestLog] };
    await mounted.unmount();
    await setVisibility('visible');
    return stats;
  }
  const a = await runDesign(NaiveIntervalPolling);
  const b = await runDesign(ChainedTimeoutPolling);
  setupDom();
  const c = await runDesign(RobustPolling);
  assert(a.maxConcurrent > 1, `데모 A maxConcurrent>1 (${a.maxConcurrent})`);
  assertEqual(b.maxConcurrent, 1, '데모 B maxConcurrent=1');
  assertEqual(c.maxConcurrent, 1, '데모 C maxConcurrent=1');
  assert(a.requestsWhileHidden >= 1, '데모 A hidden 요청 존재');
  assert(b.requestsWhileHidden >= 1, '데모 B hidden 요청 존재');
  assertEqual(c.requestsWhileHidden, 0, '데모 C hidden 요청 0');
}

async function run() {
  console.log('=== react-polling-overlap-visibility-backoff tests ===');
  testNormalizeInterval();
  testBackoffSchedule();
  testFakeClockInterval();
  await testAOverlap();
  await testAOutOfOrder();
  await testAHiddenPolling();
  await testANoBackoff();
  await testASetStateAfterUnmount();
  await testALatencyEqualsInterval();
  await testBNoOverlap();
  await testBStillPollsWhenHidden();
  await testBFixedErrorRetry();
  await testBUnmountCancelsSetState();
  await testBIntervalChangeRestarts();
  await testCNoOverlapAndNoStale();
  await testCVisibilityPauseResume();
  await testCHiddenAtMount();
  await testCBackoffAndReset();
  await testCBackoffCap();
  await testCStopCondition();
  await testCAbortOnUnmount();
  await testCParamChangeAbortsOld();
  await testCQuickVisibilityToggle();
  await testCExposesApi();
  await testCNegativeIntervalRejected();
  await testAZeroIntervalRejected();
  await testDemoScenarioMetrics();

  console.log('\n=== SUMMARY ===');
  const passed = results.filter((r) => r.startsWith('PASS')).length;
  console.log(`PASS ${passed} FAIL ${failed} (assertions ${results.length}, test functions 27)`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
