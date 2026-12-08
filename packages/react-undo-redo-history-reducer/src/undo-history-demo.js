process.env.NODE_ENV = 'development';

import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { createElement } from 'react';
import { setupTestEnvironment, setInputValue, setTextareaValue, triggerBlur } from './test-helpers.js';
import {
  FailureANoFutureClear,
  FailureBEveryKeystroke,
  FailureCSharedReference,
  FailureDUnlimitedHistory,
} from './failure-designs.js';
import { MemoEditorWithHistory, SimpleHistoryComponent } from './success-components.js';

setupTestEnvironment();

console.log('=== React 실행 취소/다시 실행 히스토리 reducer 설계 비교 ===\n');

console.log('## 시나리오 1: undo 2번 뒤 새 입력 후 redo');
console.log('각 설계에서 "a" → "ab" → "abc" 입력, undo 2번 ("a"), 새 입력 "aX", redo\n');

const scenario1Results = [];

{
  const container = document.createElement('div');
  const root = createRoot(container);
  act(() => {
    root.render(createElement(FailureANoFutureClear, { initialDoc: { title: '', body: '', tags: [] } }));
  });
  const input = container.querySelector('input');
  const undoBtn = container.querySelector('button:nth-of-type(1)');
  const redoBtn = container.querySelector('button:nth-of-type(2)');
  act(() => { setInputValue(input, 'a'); });
  act(() => { setInputValue(input, 'ab'); });
  act(() => { setInputValue(input, 'abc'); });
  act(() => { undoBtn.click(); });
  act(() => { undoBtn.click(); });
  act(() => { setInputValue(input, 'aX'); });
  act(() => { redoBtn.click(); });
  const result = container.querySelector('[data-testid="title"]').textContent;
  scenario1Results.push({ design: 'A (future 미삭제)', result });
  act(() => { root.unmount(); });
}

{
  const container = document.createElement('div');
  const root = createRoot(container);
  act(() => {
    root.render(createElement(MemoEditorWithHistory, { initialDoc: { title: '', body: '', tags: [] }, limit: 50 }));
  });
  const input = container.querySelector('[data-testid="title-input"]');
  const undoBtn = container.querySelector('[data-testid="undo"]');
  const redoBtn = container.querySelector('[data-testid="redo"]');
  act(() => { setInputValue(input, 'a'); });
  act(() => { setInputValue(input, 'ab'); });
  act(() => { setInputValue(input, 'abc'); });
  act(() => { undoBtn.click(); });
  act(() => { undoBtn.click(); });
  act(() => { setInputValue(input, 'aX'); });
  const redoDisabled = redoBtn.disabled;
  scenario1Results.push({ design: 'E (성공)', result: redoDisabled ? '(redo disabled)' : '(redo enabled)' });
  act(() => { root.unmount(); });
}

console.log('| 설계 | redo 후 결과 |');
console.log('|------|-------------|');
for (const { design, result } of scenario1Results) {
  console.log(`| ${design} | ${result} |`);
}
console.log();

console.log('## 시나리오 2: "hello" 입력 후 undo 1번');
console.log('각 설계에서 "h" → "he" → "hel" → "hell" → "hello" 입력 후 undo 1번\n');

const scenario2Results = [];

{
  const container = document.createElement('div');
  const root = createRoot(container);
  act(() => {
    root.render(createElement(FailureBEveryKeystroke, { initialDoc: { title: '', body: '', tags: [] } }));
  });
  const input = container.querySelector('input');
  const undoBtn = container.querySelector('button:nth-of-type(1)');
  act(() => { setInputValue(input, 'h'); });
  act(() => { setInputValue(input, 'he'); });
  act(() => { setInputValue(input, 'hel'); });
  act(() => { setInputValue(input, 'hell'); });
  act(() => { setInputValue(input, 'hello'); });
  const pastLength = container.querySelector('[data-testid="past-length"]').textContent;
  act(() => { undoBtn.click(); });
  const result = container.querySelector('[data-testid="title"]').textContent;
  scenario2Results.push({ design: 'B (키 입력마다 기록)', pastLength, result });
  act(() => { root.unmount(); });
}

{
  const container = document.createElement('div');
  const root = createRoot(container);
  act(() => {
    root.render(createElement(MemoEditorWithHistory, { initialDoc: { title: '', body: '', tags: [] }, limit: 50 }));
  });
  const input = container.querySelector('[data-testid="title-input"]');
  const undoBtn = container.querySelector('[data-testid="undo"]');
  act(() => { setInputValue(input, 'h'); });
  act(() => { setInputValue(input, 'he'); });
  act(() => { setInputValue(input, 'hel'); });
  act(() => { setInputValue(input, 'hell'); });
  act(() => { setInputValue(input, 'hello'); });
  const pastLength = container.querySelector('[data-testid="past-length"]').textContent;
  act(() => { undoBtn.click(); });
  const result = container.querySelector('[data-testid="title"]').textContent;
  scenario2Results.push({ design: 'E (성공, grouping)', pastLength, result });
  act(() => { root.unmount(); });
}

console.log('| 설계 | past 길이 | undo 1번 후 |');
console.log('|------|-----------|------------|');
for (const { design, pastLength, result } of scenario2Results) {
  console.log(`| ${design} | ${pastLength} | ${result} |`);
}
console.log();

console.log('## 시나리오 3: 태그 추가 후 undo');
console.log('각 설계에서 태그 추가 후 undo\n');

const scenario3Results = [];

{
  const container = document.createElement('div');
  const root = createRoot(container);
  act(() => {
    root.render(createElement(FailureCSharedReference, { initialDoc: { title: 'memo', body: '', tags: [] } }));
  });
  const addTagBtn = container.querySelector('button:nth-of-type(1)');
  const undoBtn = container.querySelector('button:nth-of-type(2)');
  act(() => { addTagBtn.click(); });
  act(() => { undoBtn.click(); });
  const result = container.querySelector('[data-testid="tags"]').textContent;
  scenario3Results.push({ design: 'C (공유 참조)', result: result || '(empty)' });
  act(() => { root.unmount(); });
}

{
  const container = document.createElement('div');
  const root = createRoot(container);
  act(() => {
    root.render(createElement(MemoEditorWithHistory, { initialDoc: { title: 'memo', body: '', tags: [] }, limit: 50 }));
  });
  const addTagBtn = container.querySelector('[data-testid="add-tag"]');
  const undoBtn = container.querySelector('[data-testid="undo"]');
  act(() => { addTagBtn.click(); });
  act(() => { undoBtn.click(); });
  const result = container.querySelector('[data-testid="tags"]').textContent;
  scenario3Results.push({ design: 'E (성공, 불변)', result: result || '(empty)' });
  act(() => { root.unmount(); });
}

console.log('| 설계 | undo 후 태그 |');
console.log('|------|-------------|');
for (const { design, result } of scenario3Results) {
  console.log(`| ${design} | ${result} |`);
}
console.log();

console.log('## 시나리오 4a: 500회 편집 후 past 길이 (group 묶음)');
console.log('각 설계에서 같은 group으로 500회 편집\n');

const scenario4aResults = [];

{
  const container = document.createElement('div');
  const root = createRoot(container);
  act(() => {
    root.render(createElement(FailureDUnlimitedHistory, { initialDoc: { title: '', body: '', tags: [] } }));
  });
  const input = container.querySelector('input');
  for (let i = 0; i < 500; i++) {
    act(() => { setInputValue(input, `title${i}`); });
  }
  const pastLength = container.querySelector('[data-testid="past-length"]').textContent;
  scenario4aResults.push({ design: 'D (무제한)', pastLength });
  act(() => { root.unmount(); });
}

{
  const container = document.createElement('div');
  const root = createRoot(container);
  act(() => {
    root.render(createElement(MemoEditorWithHistory, { initialDoc: { title: '', body: '', tags: [] }, limit: 50 }));
  });
  const input = container.querySelector('[data-testid="title-input"]');
  for (let i = 0; i < 500; i++) {
    act(() => { setInputValue(input, `title${i}`); });
  }
  const pastLength = container.querySelector('[data-testid="past-length"]').textContent;
  scenario4aResults.push({ design: 'E (성공, group 묶음)', pastLength });
  act(() => { root.unmount(); });
}

console.log('| 설계 | past 길이 |');
console.log('|------|-----------|');
for (const { design, pastLength } of scenario4aResults) {
  console.log(`| ${design} | ${pastLength} |`);
}
console.log();

console.log('## 시나리오 4b: 500회 편집 후 past 길이 (매 편집 commit)');
console.log('각 설계에서 매 편집마다 commit\n');

const scenario4bResults = [];

{
  const container = document.createElement('div');
  const root = createRoot(container);
  act(() => {
    root.render(createElement(FailureDUnlimitedHistory, { initialDoc: { title: '', body: '', tags: [] } }));
  });
  const input = container.querySelector('input');
  for (let i = 0; i < 500; i++) {
    act(() => { setInputValue(input, `title${i}`); });
  }
  const pastLength = container.querySelector('[data-testid="past-length"]').textContent;
  scenario4bResults.push({ design: 'D (무제한)', pastLength });
  act(() => { root.unmount(); });
}

{
  const container = document.createElement('div');
  const root = createRoot(container);
  act(() => {
    root.render(createElement(MemoEditorWithHistory, { initialDoc: { title: '', body: '', tags: [] }, limit: 50 }));
  });
  const input = container.querySelector('[data-testid="title-input"]');
  for (let i = 0; i < 500; i++) {
    act(() => { setInputValue(input, `title${i}`); });
    act(() => { triggerBlur(input); });
  }
  const pastLength = container.querySelector('[data-testid="past-length"]').textContent;
  scenario4bResults.push({ design: 'E (성공, limit=50)', pastLength });
  act(() => { root.unmount(); });
}

console.log('| 설계 | past 길이 |');
console.log('|------|-----------|');
for (const { design, pastLength } of scenario4bResults) {
  console.log(`| ${design} | ${pastLength} |`);
}
console.log();

console.log('## 시나리오 5: 빈 과거 undo 렌더 횟수 (설계 E)');
console.log('SimpleHistoryComponent에서 빈 과거 undo 시 컴포넌트 호출/자식 렌더/effect 실행 횟수\n');

{
  const { resetRenderCounters, getRenderCounters } = await import('./success-components.js');
  const container = document.createElement('div');
  const root = createRoot(container);
  
  resetRenderCounters();
  
  act(() => {
    root.render(createElement(SimpleHistoryComponent, { initialDoc: { title: 'initial', body: '', tags: [] } }));
  });
  const beforeCounters = getRenderCounters();
  const undoBtn = container.querySelector('[data-testid="undo"]');
  act(() => { undoBtn.click(); });
  const afterCounters = getRenderCounters();
  
  console.log(`컴포넌트 호출: ${beforeCounters.componentRenderCount}→${afterCounters.componentRenderCount}`);
  console.log(`자식 렌더: ${beforeCounters.childRenderCount}→${afterCounters.childRenderCount}`);
  console.log(`effect 실행: ${beforeCounters.effectExecutionCount}→${afterCounters.effectExecutionCount}`);
  console.log(`(React 19 useReducer: 같은 state 반환 시 컴포넌트 재호출 없음)`);
  act(() => { root.unmount(); });
}
console.log();

console.log('## 설계 비교 요약표');
console.log();
console.log('| 설계 | future 삭제 | 키 묶음 | 불변 갱신 | 길이 제한 | 경계 no-op |');
console.log('|------|------------|---------|-----------|-----------|-----------|');
console.log('| A | X | - | - | - | - |');
console.log('| B | O | X | - | - | - |');
console.log('| C | O | - | X | - | - |');
console.log('| D | O | - | O | X | - |');
console.log('| E | O | O | O | O | O |');
console.log();

console.log('=== 비교 완료 ===');
