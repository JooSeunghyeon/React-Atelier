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
} from './polling.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function setupDom(visibility = 'visible') {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', {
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
    value: visibility,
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

async function advance(clock, ms) {
  await act(async () => {
    clock.advance(ms);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function mount(Design, props) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(createElement(Design, props));
  });
  return {
    async unmount() {
      await act(async () => {
        root.unmount();
      });
    },
  };
}

async function measureOverlap(Design) {
  setupDom();
  const clock = createFakeClock();
  const fetcher = createControllableFetch(clock, {
    script: [
      { latencyMs: 2500, payload: { n: 1 } },
      { latencyMs: 2500, payload: { n: 2 } },
      { latencyMs: 2500, payload: { n: 3 } },
    ],
  });
  const handle = await mount(Design, { fetcher, intervalMs: 1000, clock });
  await advance(clock, 0);
  await advance(clock, 1000);
  await advance(clock, 1000);
  const result = {
    maxConcurrent: fetcher.stats.maxConcurrent,
    inFlight: fetcher.stats.inFlight,
  };
  await handle.unmount();
  return result;
}

async function measureStale(Design) {
  setupDom();
  const clock = createFakeClock();
  const fetcher = createControllableFetch(clock, {
    script: [
      { latencyMs: 2500, payload: { n: 1 } },
      { latencyMs: 300, payload: { n: 2 } },
    ],
  });
  const handle = await mount(Design, { fetcher, intervalMs: 1000, clock });
  await advance(clock, 0);
  await advance(clock, 1000);
  await advance(clock, 300);
  await advance(clock, 1200);
  const result = { staleOverwrites: fetcher.stats.staleOverwrites };
  await handle.unmount();
  return result;
}

async function measureHidden(Design) {
  setupDom();
  const clock = createFakeClock();
  const fetcher = createControllableFetch(clock, { defaultLatencyMs: 50 });
  const handle = await mount(Design, { fetcher, intervalMs: 1000, clock });
  await advance(clock, 50);
  await setVisibility('hidden');
  await advance(clock, 50);
  await advance(clock, 2000);
  await advance(clock, 50);
  const result = { requestsWhileHidden: fetcher.stats.requestsWhileHidden };
  await handle.unmount();
  await setVisibility('visible');
  return result;
}

async function measureErrors(name, Design) {
  setupDom();
  const clock = createFakeClock();
  const starts = [];
  const backoff = [];
  const base = createControllableFetch(clock, {
    script: [
      { latencyMs: 100, error: new Error('e1') },
      { latencyMs: 100, error: new Error('e2') },
      { latencyMs: 100, error: new Error('e3') },
      { latencyMs: 100, payload: { ok: true } },
    ],
  });
  const fetcher = async (...args) => {
    starts.push(clock.now());
    return base(...args);
  };
  Object.assign(fetcher, base);
  const handle = await mount(Design, {
    fetcher,
    intervalMs: 1000,
    clock,
    backoffBaseMs: 1000,
    backoffCapMs: 30000,
    onState: (e) => {
      if (e.type === 'error' && typeof e.nextDelayMs === 'number') {
        backoff.push(e.nextDelayMs);
      }
    },
  });
  if (name === 'A') {
    // setInterval 경계만 진행 → start-to-start = 1000
    await advance(clock, 1000);
    await advance(clock, 1000);
    await advance(clock, 1000);
  } else if (name === 'B') {
    // settle(100) + interval(1000) 체인
    await advance(clock, 100);
    await advance(clock, 1000);
    await advance(clock, 100);
    await advance(clock, 1000);
    await advance(clock, 100);
    await advance(clock, 1000);
    await advance(clock, 100);
  } else {
    // settle(100) + backoff 1000/2000/4000
    await advance(clock, 100);
    await advance(clock, 1000);
    await advance(clock, 100);
    await advance(clock, 2000);
    await advance(clock, 100);
    await advance(clock, 4000);
    await advance(clock, 100);
  }
  await handle.unmount();
  if (name === 'C') {
    return { errorRetryDelays: backoff.slice(0, 3) };
  }
  const gaps = [];
  for (let i = 1; i < Math.min(starts.length, 4); i += 1) {
    gaps.push(starts[i] - starts[i - 1]);
  }
  return { errorRetryDelays: gaps.slice(0, 3) };
}

async function measureLateUnmount(Design) {
  setupDom();
  const clock = createFakeClock();
  const fetcher = createControllableFetch(clock, {
    script: [{ latencyMs: 2000, payload: { late: true } }],
  });
  const handle = await mount(Design, { fetcher, intervalMs: 5000, clock });
  await advance(clock, 0);
  await handle.unmount();
  await advance(clock, 2000);
  return { setStateAfterUnmount: fetcher.stats.setStateAfterUnmount };
}

async function measureTenSecondBundle(name, Design) {
  setupDom();
  const clock = createFakeClock();
  const script = [];
  for (let i = 0; i < 20; i += 1) {
    if (i === 0) {
      script.push({ latencyMs: 2500, payload: { n: 1 } });
    } else if (i === 1 || i === 2) {
      script.push({ latencyMs: 300, payload: { n: i + 1 } });
    } else {
      script.push({ latencyMs: 200, payload: { n: i + 1 } });
    }
  }
  const fetcher = createControllableFetch(clock, { script, defaultLatencyMs: 200 });
  const handle = await mount(Design, {
    fetcher,
    intervalMs: 1000,
    clock,
    backoffBaseMs: 1000,
    backoffCapMs: 30000,
  });
  await advance(clock, 0);
  // 0..3000 visible with slow/fast mix
  for (let t = 0; t < 30; t += 1) {
    await advance(clock, 100);
  }
  await setVisibility('hidden');
  for (let t = 0; t < 20; t += 1) {
    await advance(clock, 100);
  }
  await setVisibility('visible');
  for (let t = 0; t < 50; t += 1) {
    await advance(clock, 100);
  }
  // total advanced: 3000+2000+5000 = 10000
  const bundle = {
    totalRequests: fetcher.stats.totalRequests,
    maxConcurrent: fetcher.stats.maxConcurrent,
    staleOverwrites: fetcher.stats.staleOverwrites,
    requestsWhileHidden: fetcher.stats.requestsWhileHidden,
  };
  await handle.unmount();
  return bundle;
}

console.log('=== React 폴링 겹침·visibility·backoff 설계 비교 데모 ===\n');
console.log('고정 시나리오 묶음:');
console.log('- overlap: interval=1000, latency=[2500,300,300]');
console.log('- hidden: interval=1000, latency=50, hidden 2초');
console.log('- errors: 연속 3회 실패 (C: base=1000 ×2 cap=30000)');
console.log('- late unmount: latency=2000 중 언마운트');
console.log('- 10s bundle: 가상 10초 + 중간 2초 hidden\n');

const designs = [
  ['A', NaiveIntervalPolling],
  ['B', ChainedTimeoutPolling],
  ['C', RobustPolling],
];

const rows = [];
for (const [name, Design] of designs) {
  const overlap = await measureOverlap(Design);
  const stale = await measureStale(Design);
  const hidden = await measureHidden(Design);
  const errors = await measureErrors(name, Design);
  const late = await measureLateUnmount(Design);
  const bundle = await measureTenSecondBundle(name, Design);
  rows.push({
    name,
    totalRequests: bundle.totalRequests,
    maxConcurrent: Math.max(overlap.maxConcurrent, bundle.maxConcurrent),
    staleOverwrites: Math.max(stale.staleOverwrites, bundle.staleOverwrites),
    requestsWhileHidden: Math.max(hidden.requestsWhileHidden, bundle.requestsWhileHidden),
    errorRetryDelays: errors.errorRetryDelays,
    setStateAfterUnmount: late.setStateAfterUnmount,
    overlap,
    stale,
    hidden,
    bundle,
  });
}

for (const r of rows) {
  console.log(`## ${r.name}`);
  console.log(`- totalRequests (10s bundle): ${r.totalRequests}`);
  console.log(`- maxConcurrent: ${r.maxConcurrent}`);
  console.log(`- staleOverwrites: ${r.staleOverwrites}`);
  console.log(`- requestsWhileHidden: ${r.requestsWhileHidden}`);
  console.log(`- errorRetryDelays: [${r.errorRetryDelays.join(', ')}]`);
  console.log(`- setStateAfterUnmount: ${r.setStateAfterUnmount}`);
  console.log('');
}

console.log(
  '| 설계 | totalRequests | maxConcurrent | staleOverwrites | hidden요청 | errorRetryDelays | setStateAfterUnmount |'
);
console.log(
  '|------|---------------|---------------|-----------------|------------|------------------|----------------------|'
);
for (const r of rows) {
  console.log(
    `| ${r.name} | ${r.totalRequests} | ${r.maxConcurrent} | ${r.staleOverwrites} | ${r.requestsWhileHidden} | [${r.errorRetryDelays.join(', ')}] | ${r.setStateAfterUnmount} |`
  );
}

console.log('\n관측 요약:');
console.log(
  `A: 겹침(max=${rows[0].maxConcurrent}), stale=${rows[0].staleOverwrites}, hidden=${rows[0].requestsWhileHidden}, retry=[${rows[0].errorRetryDelays.join(', ')}], afterUnmount=${rows[0].setStateAfterUnmount}`
);
console.log(
  `B: 겹침없음(max=${rows[1].maxConcurrent}), stale=${rows[1].staleOverwrites}, hidden=${rows[1].requestsWhileHidden}, retry=[${rows[1].errorRetryDelays.join(', ')}], afterUnmount=${rows[1].setStateAfterUnmount}`
);
console.log(
  `C: 겹침없음(max=${rows[2].maxConcurrent}), stale=${rows[2].staleOverwrites}, hidden=${rows[2].requestsWhileHidden}, backoff=[${rows[2].errorRetryDelays.join(', ')}], afterUnmount=${rows[2].setStateAfterUnmount}`
);
