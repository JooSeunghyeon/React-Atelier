process.env.NODE_ENV = 'development';

import { createElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { JSDOM } from 'jsdom';
import { createFakeClock, createDebounce } from './debounce.js';
import {
  useDesignARecreated,
  useDesignBStaleClosure,
  useDesignCNoCleanup,
  useDesignDLatestRefWithCleanup,
  useDesignEEffectTimer,
} from './debounce-components.js';

global.IS_REACT_ACT_ENVIRONMENT = true;

function setupEnv() {
  const dom = new JSDOM('<!DOCTYPE html><html><body><div id="root"></div></body></html>', {
    url: 'http://localhost',
    pretendToBeVisual: true,
  });
  global.window = dom.window;
  global.document = dom.window.document;
  global.IS_REACT_ACT_ENVIRONMENT = true;
  Object.defineProperty(global, 'navigator', {
    value: dom.window.navigator,
    writable: true,
    configurable: true,
  });
  return dom;
}

console.log('=== React 디바운스 타이머 식별성·언마운트 취소 설계 비교 ===\n');

console.log('## 시나리오: 3회 연속 입력 (100ms 간격)');
console.log('각 설계에서 "a" → "ab" → "abc"를 100ms 간격으로 입력 후 충분한 시간 경과\n');

const scenario1Results = [];

['A', 'B', 'C', 'D', 'E'].forEach(design => {
  setupEnv();
  const clock = createFakeClock();
  const calls = [];
  const onSearch = (q, cat) => calls.push({ q, cat });
  const root = createRoot(document.getElementById('root'));

  let containerRef;
  const useHook = {
    A: useDesignARecreated,
    B: useDesignBStaleClosure,
    C: useDesignCNoCleanup,
    D: useDesignDLatestRefWithCleanup,
    E: useDesignEEffectTimer,
  }[design];

  function Wrapper() {
    const container = useHook(onSearch, 'books', clock);
    containerRef = container;
    return null;
  }

  act(() => {
    root.render(createElement(Wrapper));
  });

  act(() => containerRef.handleChange('a'));
  clock.advance(100);
  act(() => containerRef.handleChange('ab'));
  clock.advance(100);
  act(() => containerRef.handleChange('abc'));
  clock.advance(300);

  scenario1Results.push({
    design,
    callCount: calls.length,
    lastCall: calls.length > 0 ? calls[calls.length - 1] : null,
  });
});

console.log('| 설계 | 호출 횟수 | 마지막 인자 |');
console.log('|------|-----------|-------------|');
scenario1Results.forEach(({ design, callCount, lastCall }) => {
  const args = lastCall ? `q="${lastCall.q}", cat="${lastCall.cat}"` : 'N/A';
  console.log(`| ${design} | ${callCount} | ${args} |`);
});

console.log('\n## 시나리오: category 변경');
console.log('입력 중 category를 "books" → "music"으로 변경\n');

const scenario2Results = [];

['B', 'D', 'E'].forEach(design => {
  setupEnv();
  const clock = createFakeClock();
  const calls = [];
  const onSearch = (q, cat) => calls.push({ q, cat });
  const root = createRoot(document.getElementById('root'));

  let containerRef;
  const useHook = {
    B: useDesignBStaleClosure,
    D: useDesignDLatestRefWithCleanup,
    E: useDesignEEffectTimer,
  }[design];

  function Wrapper({ category }) {
    const container = useHook(onSearch, category, clock);
    containerRef = container;
    return null;
  }

  act(() => {
    root.render(createElement(Wrapper, { category: 'books' }));
  });

  act(() => containerRef.handleChange('test'));
  clock.advance(100);

  act(() => {
    root.render(createElement(Wrapper, { category: 'music' }));
  });

  clock.advance(200);
  const callsAt200 = calls.length;
  clock.advance(100);
  const callsAt300 = calls.length;

  scenario2Results.push({
    design,
    callCountAt200: callsAt200,
    callCountAt300: callsAt300,
    lastCall: calls.length > 0 ? calls[calls.length - 1] : null,
  });
});

console.log('| 설계 | 200ms 시점 | 300ms 시점 | category | 비고 |');
console.log('|------|-----------|-----------|----------|------|');
scenario2Results.forEach(({ design, callCountAt200, callCountAt300, lastCall }) => {
  const cat = lastCall ? lastCall.cat : 'N/A';
  const note = design === 'E' && callCountAt200 === 0 && callCountAt300 === 1 ? '타이머 재시작' : '';
  console.log(`| ${design} | ${callCountAt200} | ${callCountAt300} | ${cat} | ${note} |`);
});

console.log('\n## 시나리오: 언마운트');
console.log('입력 후 대기 중 컴포넌트 언마운트\n');

const scenario3Results = [];

['C', 'D', 'E'].forEach(design => {
  setupEnv();
  const clock = createFakeClock();
  const calls = [];
  const onSearch = (q, cat) => calls.push({ q, cat });
  const root = createRoot(document.getElementById('root'));

  let containerRef;
  const useHook = {
    C: useDesignCNoCleanup,
    D: useDesignDLatestRefWithCleanup,
    E: useDesignEEffectTimer,
  }[design];

  function Wrapper() {
    const container = useHook(onSearch, 'books', clock);
    containerRef = container;
    return null;
  }

  act(() => {
    root.render(createElement(Wrapper));
  });

  act(() => {
    containerRef.handleChange('test');
  });

  act(() => {
    root.unmount();
  });

  clock.advance(300);

  scenario3Results.push({
    design,
    callCount: calls.length,
  });
});

console.log('| 설계 | 호출 횟수 | 타이머 취소 |');
console.log('|------|-----------|-------------|');
scenario3Results.forEach(({ design, callCount }) => {
  console.log(`| ${design} | ${callCount} | ${callCount === 0 ? '✓' : '✗'} |`);
});

console.log('\n## 시나리오: Enter 제출 (flush)');
console.log('설계 D에서 Enter 키로 즉시 제출\n');

setupEnv();
const clock4 = createFakeClock();
const calls4 = [];
const onSearch4 = (q, cat) => calls4.push({ q, cat });
const root4 = createRoot(document.getElementById('root'));

let containerRef4;
function Wrapper4() {
  const container = useDesignDLatestRefWithCleanup(onSearch4, 'books', clock4);
  containerRef4 = container;
  return null;
}

act(() => {
  root4.render(createElement(Wrapper4));
});

act(() => containerRef4.handleChange('test'));
clock4.advance(100);
act(() => containerRef4.handleSubmit());

const callsBeforeAdvance = calls4.length;
clock4.advance(300);
const callsAfterAdvance = calls4.length;

console.log(`즉시 호출: ${callsBeforeAdvance}회`);
console.log(`타이머 진행 후 추가 호출: ${callsAfterAdvance - callsBeforeAdvance}회`);

console.log('\n## 경계 케이스');

console.log('\n### 빈 문자열');
setupEnv();
const clock5 = createFakeClock();
const calls5 = [];
const onSearch5 = (q, cat) => calls5.push({ q, cat });
const root5 = createRoot(document.getElementById('root'));

let containerRef5;
function Wrapper5() {
  const container = useDesignDLatestRefWithCleanup(onSearch5, 'books', clock5);
  containerRef5 = container;
  return null;
}

act(() => {
  root5.render(createElement(Wrapper5));
});

act(() => containerRef5.handleChange(''));
clock5.advance(300);
console.log(`설계 D에서 빈 문자열 입력 시 호출 횟수: ${calls5.length}`);

console.log('\n### 같은 값 반복');
setupEnv();
const clock6 = createFakeClock();
const calls6 = [];
const onSearch6 = (q, cat) => calls6.push({ q, cat });
const root6 = createRoot(document.getElementById('root'));

let containerRef6;
function Wrapper6() {
  const container = useDesignDLatestRefWithCleanup(onSearch6, 'books', clock6);
  containerRef6 = container;
  return null;
}

act(() => {
  root6.render(createElement(Wrapper6));
});

act(() => containerRef6.handleChange('test'));
clock6.advance(100);
act(() => containerRef6.handleChange('test'));
clock6.advance(100);
act(() => containerRef6.handleChange('test'));
clock6.advance(300);
console.log(`같은 값 3회 입력 시 호출 횟수: ${calls6.length}`);

console.log('\n### wait=0');
setupEnv();
const clock7 = createFakeClock();
const calls7 = [];
const debounced7 = createDebounce((q) => calls7.push(q), 0, {
  setTimeout: clock7.setTimeout.bind(clock7),
  clearTimeout: clock7.clearTimeout.bind(clock7),
});

debounced7('a');
debounced7('ab');
console.log(`advance(0) 전 호출 횟수: ${calls7.length}`);
clock7.advance(0);
console.log(`advance(0) 후 호출 횟수: ${calls7.length}, 마지막 인자: ${calls7[calls7.length - 1]}`);

console.log('\n### cancel 후 flush');
setupEnv();
const clock8 = createFakeClock();
const calls8 = [];
const onSearch8 = (q, cat) => calls8.push({ q, cat });
const root8 = createRoot(document.getElementById('root'));

let containerRef8;
function Wrapper8() {
  const container = useDesignDLatestRefWithCleanup(onSearch8, 'books', clock8);
  containerRef8 = container;
  return null;
}

act(() => {
  root8.render(createElement(Wrapper8));
});

act(() => containerRef8.handleChange('test'));
act(() => containerRef8.debounced.cancel());
act(() => containerRef8.debounced.flush());
console.log(`cancel 후 flush 호출 횟수: ${calls8.length} (대기 없으므로 0)`);

console.log('\n### 부모 인라인 onSearch 재렌더 (설계 E)');
setupEnv();
const clock9 = createFakeClock();
const calls9 = [];
const root9 = createRoot(document.getElementById('root'));

let containerRef9;
let renderCount9 = 0;
function Wrapper9() {
  renderCount9++;
  const onSearch9 = (q, cat) => calls9.push({ q, cat, render: renderCount9 });
  const container = useDesignEEffectTimer(onSearch9, 'books', clock9);
  containerRef9 = container;
  return null;
}

act(() => {
  root9.render(createElement(Wrapper9));
});

act(() => {
  containerRef9.handleChange('test');
});
clock9.advance(100);

act(() => {
  root9.render(createElement(Wrapper9));
});

clock9.advance(200);
const callsAt200_e = calls9.length;
clock9.advance(100);
const callsAt300_e = calls9.length;

console.log(`200ms 시점: ${callsAt200_e}회, 300ms 시점: ${callsAt300_e}회`);
if (calls9.length > 0) {
  console.log(`렌더 카운트: ${calls9[0].render} (타이머 재시작됨)`);
}

console.log('\n=== 비교 완료 ===');
