process.env.NODE_ENV = 'development';

import { createElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { JSDOM } from 'jsdom';
import { createFakeClock } from './debounce.js';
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

['A', 'B', 'C', 'D'].forEach(design => {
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

['B', 'D'].forEach(design => {
  setupEnv();
  const clock = createFakeClock();
  const calls = [];
  const onSearch = (q, cat) => calls.push({ q, cat });
  const root = createRoot(document.getElementById('root'));

  let containerRef;
  const useHook = {
    B: useDesignBStaleClosure,
    D: useDesignDLatestRefWithCleanup,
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

  scenario2Results.push({
    design,
    callCount: calls.length,
    lastCall: calls.length > 0 ? calls[calls.length - 1] : null,
  });
});

console.log('| 설계 | 호출 횟수 | category |');
console.log('|------|-----------|----------|');
scenario2Results.forEach(({ design, callCount, lastCall }) => {
  const cat = lastCall ? lastCall.cat : 'N/A';
  console.log(`| ${design} | ${callCount} | ${cat} |`);
});

console.log('\n## 시나리오: 언마운트');
console.log('입력 후 대기 중 컴포넌트 언마운트\n');

const scenario3Results = [];

['C', 'D'].forEach(design => {
  setupEnv();
  const clock = createFakeClock();
  const calls = [];
  const onSearch = (q, cat) => calls.push({ q, cat });
  const root = createRoot(document.getElementById('root'));

  let containerRef;
  const useHook = {
    C: useDesignCNoCleanup,
    D: useDesignDLatestRefWithCleanup,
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
const onSearch7 = (q, cat) => calls7.push({ q, cat });
const root7 = createRoot(document.getElementById('root'));

let containerRef7;
function Wrapper7() {
  const container = useDesignDLatestRefWithCleanup(onSearch7, 'books', clock7);
  containerRef7 = container;
  return null;
}

act(() => {
  root7.render(createElement(Wrapper7));
});

act(() => containerRef7.handleChange('a'));
act(() => containerRef7.handleChange('ab'));
clock7.advance(0);
console.log(`wait=0에서 호출 횟수: ${calls7.length}`);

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

console.log('\n=== 비교 완료 ===');
