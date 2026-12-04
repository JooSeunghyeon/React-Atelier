process.env.NODE_ENV = 'development';

import { createElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { setupTestEnvironment, resetTestResults, getTestResults, assert, assertEqual, assertDeepEqual } from './test-helpers.js';
import { createFakeClock, createDebounce } from './debounce.js';
import {
  useDesignARecreated,
  useDesignBStaleClosure,
  useDesignCNoCleanup,
  useDesignDLatestRefWithCleanup,
  useDesignEEffectTimer,
} from './debounce-components.js';

global.IS_REACT_ACT_ENVIRONMENT = true;

function testBasicDebounce() {
  console.log('\n1. 기본 디바운스 동작');
  const clock = createFakeClock();
  const calls = [];
  const debounced = createDebounce((x) => calls.push(x), 300, {
    setTimeout: clock.setTimeout.bind(clock),
    clearTimeout: clock.clearTimeout.bind(clock),
  });

  debounced(1);
  debounced(2);
  debounced(3);
  clock.advance(100);
  assertEqual(calls.length, 0, '100ms 후 아직 호출 안 됨');
  clock.advance(200);
  assertEqual(calls.length, 1, '300ms 후 1회 호출');
  assertDeepEqual(calls, [3], '마지막 인자로 호출됨');
}

function testDebounceCancel() {
  console.log('\n2. cancel 동작');
  const clock = createFakeClock();
  const calls = [];
  const debounced = createDebounce((x) => calls.push(x), 300, {
    setTimeout: clock.setTimeout.bind(clock),
    clearTimeout: clock.clearTimeout.bind(clock),
  });

  debounced(1);
  debounced(2);
  clock.advance(100);
  debounced.cancel();
  clock.advance(300);
  assertEqual(calls.length, 0, 'cancel 후 호출 안 됨');
  assertEqual(clock.pendingCount(), 0, 'cancel 후 대기 타이머 없음');
}

function testDebounceFlush() {
  console.log('\n3. flush 동작');
  const clock = createFakeClock();
  const calls = [];
  const debounced = createDebounce((x) => calls.push(x), 300, {
    setTimeout: clock.setTimeout.bind(clock),
    clearTimeout: clock.clearTimeout.bind(clock),
  });

  debounced(1);
  debounced(2);
  clock.advance(100);
  debounced.flush();
  assertEqual(calls.length, 1, 'flush 후 즉시 호출');
  assertDeepEqual(calls, [2], '대기 중 인자로 호출됨');
  assertEqual(clock.pendingCount(), 0, 'flush 후 대기 타이머 없음');
  clock.advance(300);
  assertEqual(calls.length, 1, 'flush 후 타이머 진행해도 추가 호출 없음');
}

function testDebounceFlushEmpty() {
  console.log('\n4. flush 대기 없을 때');
  const clock = createFakeClock();
  const calls = [];
  const debounced = createDebounce((x) => calls.push(x), 300, {
    setTimeout: clock.setTimeout.bind(clock),
    clearTimeout: clock.clearTimeout.bind(clock),
  });

  debounced.flush();
  assertEqual(calls.length, 0, '대기 없을 때 flush는 아무것도 안 함');
}

function testDebounceCancelThenFlush() {
  console.log('\n5. cancel 후 flush');
  const clock = createFakeClock();
  const calls = [];
  const debounced = createDebounce((x) => calls.push(x), 300, {
    setTimeout: clock.setTimeout.bind(clock),
    clearTimeout: clock.clearTimeout.bind(clock),
  });

  debounced(1);
  debounced.cancel();
  debounced.flush();
  assertEqual(calls.length, 0, 'cancel 후 flush는 아무것도 안 함');
  assertEqual(clock.pendingCount(), 0, 'cancel 후 flush 뒤에도 대기 타이머 없음');
}

function testDebouncePending() {
  console.log('\n6. pending 동작');
  const clock = createFakeClock();
  const calls = [];
  const debounced = createDebounce((x) => calls.push(x), 300, {
    setTimeout: clock.setTimeout.bind(clock),
    clearTimeout: clock.clearTimeout.bind(clock),
  });

  assertEqual(debounced.pending(), false, '초기에는 대기 없음');
  debounced(1);
  assertEqual(debounced.pending(), true, '호출 후 대기 중');
  clock.advance(300);
  assertEqual(debounced.pending(), false, '실행 후 대기 없음');
}

function testDebounceZeroWait() {
  console.log('\n7. wait=0');
  const clock = createFakeClock();
  const calls = [];
  const debounced = createDebounce((x) => calls.push(x), 0, {
    setTimeout: clock.setTimeout.bind(clock),
    clearTimeout: clock.clearTimeout.bind(clock),
  });

  debounced(1);
  debounced(2);
  clock.advance(0);
  assertEqual(calls.length, 1, 'wait=0에서 즉시 호출');
  assertDeepEqual(calls, [2], '마지막 인자로 호출됨');
}

function testDebounceThrow() {
  console.log('\n8. 디바운스 함수가 throw');
  const clock = createFakeClock();
  const calls = [];
  const debounced = createDebounce((x) => {
    calls.push(x);
    if (x === 2) throw new Error('test error');
  }, 300, {
    setTimeout: clock.setTimeout.bind(clock),
    clearTimeout: clock.clearTimeout.bind(clock),
  });

  debounced(1);
  clock.advance(300);
  assertEqual(calls.length, 1, '첫 번째 호출 성공');

  let caughtError = null;
  debounced(2);
  try {
    clock.advance(300);
  } catch (err) {
    caughtError = err;
  }
  assertEqual(calls.length, 2, '두 번째 호출 실행됨');
  assert(caughtError !== null, 'throw된 에러가 전파됨');

  debounced(3);
  clock.advance(300);
  assertEqual(calls.length, 3, '에러 후에도 이후 호출 정상 동작');
}

function testDesignARecreated() {
  console.log('\n9. 설계 A: 렌더마다 재생성 (실패)');
  setupTestEnvironment();
  const clock = createFakeClock();
  const calls = [];
  const onSearch = (q, cat) => calls.push({ q, cat });
  const root = createRoot(document.getElementById('root'));

  let containerRef;
  function Wrapper() {
    const container = useDesignARecreated(onSearch, 'books', clock);
    containerRef = container;
    return null;
  }

  act(() => {
    root.render(createElement(Wrapper));
  });

  act(() => {
    containerRef.handleChange('a');
  });
  clock.advance(100);

  act(() => {
    containerRef.handleChange('ab');
  });
  clock.advance(100);

  act(() => {
    containerRef.handleChange('abc');
  });
  clock.advance(300);

  assertEqual(calls.length, 3, '렌더마다 새 debounce로 3회 호출됨 (디바운스 무력화)');
  assertDeepEqual(calls, [
    { q: 'a', cat: 'books' },
    { q: 'ab', cat: 'books' },
    { q: 'abc', cat: 'books' }
  ], '각 입력마다 개별 호출');
}

function testDesignBStaleClosure() {
  console.log('\n10. 설계 B: 빈 deps로 고정, stale closure (실패)');
  setupTestEnvironment();
  const clock = createFakeClock();
  const calls = [];
  const onSearch = (q, cat) => calls.push({ q, cat });
  const root = createRoot(document.getElementById('root'));

  let containerRef;
  let setCategory;
  function Wrapper({ category }) {
    const container = useDesignBStaleClosure(onSearch, category, clock);
    containerRef = container;
    return null;
  }

  act(() => {
    root.render(createElement(Wrapper, { category: 'books' }));
  });

  act(() => {
    containerRef.handleChange('a');
  });
  clock.advance(100);

  act(() => {
    containerRef.handleChange('ab');
  });
  clock.advance(100);

  act(() => {
    containerRef.handleChange('abc');
  });
  clock.advance(100);

  act(() => {
    root.render(createElement(Wrapper, { category: 'music' }));
  });

  clock.advance(200);

  assertEqual(calls.length, 1, '디바운스 동작하여 1회 호출');
  assertDeepEqual(calls, [
    { q: 'abc', cat: 'books' }
  ], '옛 category로 호출됨 (stale closure)');
}

function testDesignCNoCleanup() {
  console.log('\n11. 설계 C: 언마운트 정리 누락 (실패)');
  setupTestEnvironment();
  const clock = createFakeClock();
  const calls = [];
  const onSearch = (q, cat) => calls.push({ q, cat });
  const root = createRoot(document.getElementById('root'));

  let containerRef;
  function Wrapper() {
    const container = useDesignCNoCleanup(onSearch, 'books', clock);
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

  assertEqual(calls.length, 1, '언마운트 후에도 타이머가 실행되어 1회 호출됨');
  assertDeepEqual(calls, [{ q: 'test', cat: 'books' }], '언마운트 후 호출 (메모리 누수)');
}

function testDesignDLatestRefBasic() {
  console.log('\n12. 설계 D: latest ref + cleanup (성공)');
  setupTestEnvironment();
  const clock = createFakeClock();
  const calls = [];
  const onSearch = (q, cat) => calls.push({ q, cat });
  const root = createRoot(document.getElementById('root'));

  let containerRef;
  function Wrapper() {
    const container = useDesignDLatestRefWithCleanup(onSearch, 'books', clock);
    containerRef = container;
    return null;
  }

  act(() => {
    root.render(createElement(Wrapper));
  });

  act(() => {
    containerRef.handleChange('a');
  });
  clock.advance(100);

  act(() => {
    containerRef.handleChange('ab');
  });
  clock.advance(100);

  act(() => {
    containerRef.handleChange('abc');
  });
  clock.advance(300);

  assertEqual(calls.length, 1, '디바운스 동작하여 1회 호출');
  assertDeepEqual(calls, [{ q: 'abc', cat: 'books' }], '마지막 query로 호출');
}

function testDesignDCategoryChange() {
  console.log('\n13. 설계 D: category 변경 시 최신 값 사용');
  setupTestEnvironment();
  const clock = createFakeClock();
  const calls = [];
  const onSearch = (q, cat) => calls.push({ q, cat });
  const root = createRoot(document.getElementById('root'));

  let containerRef;
  function Wrapper({ category }) {
    const container = useDesignDLatestRefWithCleanup(onSearch, category, clock);
    containerRef = container;
    return null;
  }

  act(() => {
    root.render(createElement(Wrapper, { category: 'books' }));
  });

  act(() => {
    containerRef.handleChange('test');
  });
  clock.advance(100);

  act(() => {
    root.render(createElement(Wrapper, { category: 'music' }));
  });

  clock.advance(200);

  assertEqual(calls.length, 1, '1회 호출');
  assertDeepEqual(calls, [{ q: 'test', cat: 'music' }], '최신 category로 호출됨');
}

function testDesignDUnmount() {
  console.log('\n14. 설계 D: 언마운트 시 타이머 취소');
  setupTestEnvironment();
  const clock = createFakeClock();
  const calls = [];
  const onSearch = (q, cat) => calls.push({ q, cat });
  const root = createRoot(document.getElementById('root'));

  let containerRef;
  function Wrapper() {
    const container = useDesignDLatestRefWithCleanup(onSearch, 'books', clock);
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

  assertEqual(clock.pendingCount(), 0, '언마운트 직후 대기 타이머 없음');
  clock.advance(300);
  assertEqual(calls.length, 0, '언마운트 시 타이머가 취소되어 호출 안 됨');
}

function testDesignDFlush() {
  console.log('\n15. 설계 D: Enter 제출 시 flush');
  setupTestEnvironment();
  const clock = createFakeClock();
  const calls = [];
  const onSearch = (q, cat) => calls.push({ q, cat });
  const root = createRoot(document.getElementById('root'));

  let containerRef;
  function Wrapper() {
    const container = useDesignDLatestRefWithCleanup(onSearch, 'books', clock);
    containerRef = container;
    return null;
  }

  act(() => {
    root.render(createElement(Wrapper));
  });

  act(() => {
    containerRef.handleChange('test');
  });
  clock.advance(100);

  act(() => {
    containerRef.handleSubmit();
  });

  assertEqual(calls.length, 1, 'flush로 즉시 호출');
  assertDeepEqual(calls, [{ q: 'test', cat: 'books' }], '현재 query로 호출');

  clock.advance(300);
  assertEqual(calls.length, 1, 'flush 후 타이머 진행해도 추가 호출 없음');
}

function testDesignDEmptyString() {
  console.log('\n16. 설계 D: 빈 문자열 입력');
  setupTestEnvironment();
  const clock = createFakeClock();
  const calls = [];
  const onSearch = (q, cat) => calls.push({ q, cat });
  const root = createRoot(document.getElementById('root'));

  let containerRef;
  function Wrapper() {
    const container = useDesignDLatestRefWithCleanup(onSearch, 'books', clock);
    containerRef = container;
    return null;
  }

  act(() => {
    root.render(createElement(Wrapper));
  });

  act(() => {
    containerRef.handleChange('');
  });
  clock.advance(300);

  assertEqual(calls.length, 0, '빈 문자열은 debounce 호출 안 함');
}

function testDesignDSameValueRepeat() {
  console.log('\n17. 설계 D: 같은 값 반복 입력');
  setupTestEnvironment();
  const clock = createFakeClock();
  const calls = [];
  const onSearch = (q, cat) => calls.push({ q, cat });
  const root = createRoot(document.getElementById('root'));

  let containerRef;
  function Wrapper() {
    const container = useDesignDLatestRefWithCleanup(onSearch, 'books', clock);
    containerRef = container;
    return null;
  }

  act(() => {
    root.render(createElement(Wrapper));
  });

  act(() => {
    containerRef.handleChange('test');
  });
  clock.advance(100);

  act(() => {
    containerRef.handleChange('test');
  });
  clock.advance(100);

  act(() => {
    containerRef.handleChange('test');
  });
  clock.advance(300);

  assertEqual(calls.length, 1, '같은 값 반복 입력에도 1회 호출');
  assertDeepEqual(calls, [{ q: 'test', cat: 'books' }], '마지막 값으로 호출');
}

function testDesignDStrictMode() {
  console.log('\n18. 설계 D: StrictMode에서 cleanup cancel');
  setupTestEnvironment();
  const clock = createFakeClock();
  const calls = [];
  const onSearch = (q, cat) => calls.push({ q, cat });
  const root = createRoot(document.getElementById('root'));

  let containerRef;
  function Wrapper() {
    const container = useDesignDLatestRefWithCleanup(onSearch, 'books', clock);
    containerRef = container;
    return null;
  }

  act(() => {
    root.render(createElement(StrictMode, null, createElement(Wrapper)));
  });

  act(() => {
    containerRef.handleChange('test');
  });

  clock.advance(300);

  assertEqual(calls.length, 1, 'StrictMode에서도 1회 호출 (cleanup cancel이 이후 입력을 막지 않음)');
  assertDeepEqual(calls, [{ q: 'test', cat: 'books' }], '정상 호출');
}

function testDesignEBasic() {
  console.log('\n19. 설계 E: effect 타이머');
  setupTestEnvironment();
  const clock = createFakeClock();
  const calls = [];
  const onSearch = (q, cat) => calls.push({ q, cat });
  const root = createRoot(document.getElementById('root'));

  let containerRef;
  function Wrapper() {
    const container = useDesignEEffectTimer(onSearch, 'books', clock);
    containerRef = container;
    return null;
  }

  act(() => {
    root.render(createElement(Wrapper));
  });

  act(() => {
    containerRef.handleChange('a');
  });
  clock.advance(100);

  act(() => {
    containerRef.handleChange('ab');
  });
  clock.advance(100);

  act(() => {
    containerRef.handleChange('abc');
  });
  clock.advance(300);

  assertEqual(calls.length, 1, 'effect 타이머로 1회 호출');
  assertDeepEqual(calls, [{ q: 'abc', cat: 'books' }], '마지막 query로 호출');
}

function testDesignECategoryChange() {
  console.log('\n20. 설계 E: category 변경 시 타이머 재시작');
  setupTestEnvironment();
  const clock = createFakeClock();
  const calls = [];
  const onSearch = (q, cat) => calls.push({ q, cat });
  const root = createRoot(document.getElementById('root'));

  let containerRef;
  function Wrapper({ category }) {
    const container = useDesignEEffectTimer(onSearch, category, clock);
    containerRef = container;
    return null;
  }

  act(() => {
    root.render(createElement(Wrapper, { category: 'books' }));
  });

  act(() => {
    containerRef.handleChange('test');
  });
  clock.advance(100);

  act(() => {
    root.render(createElement(Wrapper, { category: 'music' }));
  });

  clock.advance(200);
  assertEqual(calls.length, 0, 'category 변경 후 200ms 시점에는 아직 호출 안 됨 (타이머 재시작)');

  clock.advance(100);
  assertEqual(calls.length, 1, 'category 변경 후 300ms 시점에 1회 호출');
  assertDeepEqual(calls, [{ q: 'test', cat: 'music' }], '최신 category로 호출됨');
}

function testDesignEUnmount() {
  console.log('\n21. 설계 E: 언마운트 시 타이머 취소');
  setupTestEnvironment();
  const clock = createFakeClock();
  const calls = [];
  const onSearch = (q, cat) => calls.push({ q, cat });
  const root = createRoot(document.getElementById('root'));

  let containerRef;
  function Wrapper() {
    const container = useDesignEEffectTimer(onSearch, 'books', clock);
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

  assertEqual(calls.length, 0, '언마운트 시 타이머가 취소되어 호출 안 됨');
}

function testDesignEEmpty() {
  console.log('\n22. 설계 E: 빈 문자열 입력');
  setupTestEnvironment();
  const clock = createFakeClock();
  const calls = [];
  const onSearch = (q, cat) => calls.push({ q, cat });
  const root = createRoot(document.getElementById('root'));

  let containerRef;
  function Wrapper() {
    const container = useDesignEEffectTimer(onSearch, 'books', clock);
    containerRef = container;
    return null;
  }

  act(() => {
    root.render(createElement(Wrapper));
  });

  act(() => {
    containerRef.handleChange('');
  });

  clock.advance(300);

  assertEqual(calls.length, 0, '빈 문자열은 effect 실행 안 함 (early return)');
}

function testDesignEStrictMode() {
  console.log('\n23. 설계 E: StrictMode에서 effect cleanup');
  setupTestEnvironment();
  const clock = createFakeClock();
  const calls = [];
  const onSearch = (q, cat) => calls.push({ q, cat });
  const root = createRoot(document.getElementById('root'));

  let containerRef;
  function Wrapper() {
    const container = useDesignEEffectTimer(onSearch, 'books', clock);
    containerRef = container;
    return null;
  }

  act(() => {
    root.render(createElement(StrictMode, null, createElement(Wrapper)));
  });

  act(() => {
    containerRef.handleChange('test');
  });

  clock.advance(300);

  assertEqual(calls.length, 1, 'StrictMode에서도 1회 호출 (cleanup이 타이머를 취소함)');
  assertDeepEqual(calls, [{ q: 'test', cat: 'books' }], '정상 호출');
}

function testDesignEInlineFunctionRecreate() {
  console.log('\n24. 설계 E: 인라인 onSearch 재생성 시 타이머 재시작');
  setupTestEnvironment();
  const clock = createFakeClock();
  const calls = [];
  const root = createRoot(document.getElementById('root'));

  let containerRef;
  let renderCount = 0;
  function Wrapper() {
    renderCount++;
    const onSearch = (q, cat) => calls.push({ q, cat, render: renderCount });
    const container = useDesignEEffectTimer(onSearch, 'books', clock);
    containerRef = container;
    return null;
  }

  act(() => {
    root.render(createElement(Wrapper));
  });

  act(() => {
    containerRef.handleChange('test');
  });
  clock.advance(100);

  act(() => {
    root.render(createElement(Wrapper));
  });

  clock.advance(200);
  assertEqual(calls.length, 0, '부모 리렌더로 onSearch 재생성 후 200ms 시점에는 아직 호출 안 됨 (타이머 재시작)');

  clock.advance(100);
  assertEqual(calls.length, 1, '부모 리렌더 후 300ms 시점에 1회 호출');
  assert(calls[0].render > 1, '부모 리렌더 후 onSearch로 호출됨 (렌더 카운트 > 1)');
}

resetTestResults();

testBasicDebounce();
testDebounceCancel();
testDebounceFlush();
testDebounceFlushEmpty();
testDebounceCancelThenFlush();
testDebouncePending();
testDebounceZeroWait();
testDebounceThrow();
testDesignARecreated();
testDesignBStaleClosure();
testDesignCNoCleanup();
testDesignDLatestRefBasic();
testDesignDCategoryChange();
testDesignDUnmount();
testDesignDFlush();
testDesignDEmptyString();
testDesignDSameValueRepeat();
testDesignDStrictMode();
testDesignEBasic();
testDesignECategoryChange();
testDesignEUnmount();
testDesignEEmpty();
testDesignEStrictMode();
testDesignEInlineFunctionRecreate();

const { results, failedTests } = getTestResults();
console.log(`\n총 ${results.length}개 검증`);
if (failedTests === 0) {
  console.log('ALL_CHECKS_PASSED');
  process.exit(0);
} else {
  console.error(`${failedTests}개 실패`);
  process.exit(1);
}
