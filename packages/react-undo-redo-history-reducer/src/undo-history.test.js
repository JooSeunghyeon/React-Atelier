import './test-helpers.js';

import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { createElement } from 'react';
import {
  resetTestResults,
  getTestResults,
  registerTest,
  assert,
  assertEqual,
  assertDeepEqual,
  setInputValue,
  setTextareaValue,
  triggerBlur,
} from './test-helpers.js';
import {
  FailureANoFutureClear,
  FailureBEveryKeystroke,
  FailureCSharedReference,
  FailureDUnlimitedHistory,
} from './failure-designs.js';
import {
  MemoEditorWithHistory,
  SimpleHistoryComponent,
  IgnoringUnknownActionReducer,
  resetRenderCounters,
  getRenderCounters,
} from './success-components.js';
import { historyReducer, useHistory } from './history-reducer.js';

resetTestResults();

function test1_failureA_future_not_cleared() {
  registerTest('test1_failureA_future_not_cleared');
  const container = document.createElement('div');
  document.body.appendChild(container);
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
  
  const titleAfterUndo = container.querySelector('[data-testid="title"]').textContent;
  assertEqual(titleAfterUndo, 'a', 'test1: 2번 undo 후 title은 "a"');
  
  act(() => { setInputValue(input, 'aX'); });
  
  const futureLength = parseInt(container.querySelector('[data-testid="future-length"]').textContent);
  assert(futureLength > 0, 'test1: 새 입력 후에도 future가 남아있음 (버그)');
  
  act(() => { redoBtn.click(); });
  
  const titleAfterRedo = container.querySelector('[data-testid="title"]').textContent;
  assertEqual(titleAfterRedo, 'ab', 'test1: redo로 버려진 "ab"가 되살아남 (버그)');
  
  act(() => { root.unmount(); });
  document.body.removeChild(container);
}

function test2_failureB_every_keystroke() {
  registerTest('test2_failureB_every_keystroke');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  
  act(() => {
    root.render(createElement(FailureBEveryKeystroke, { initialDoc: { title: '', body: '', tags: [] } }));
  });
  
  const input = container.querySelector('input');
  
  act(() => { setInputValue(input, 'h'); });
  act(() => { setInputValue(input, 'he'); });
  act(() => { setInputValue(input, 'hel'); });
  act(() => { setInputValue(input, 'hell'); });
  act(() => { setInputValue(input, 'hello'); });
  
  const pastLength = parseInt(container.querySelector('[data-testid="past-length"]').textContent);
  assertEqual(pastLength, 5, 'test2: 5번 입력 후 past 길이는 5');
  
  const undoBtn = container.querySelector('button:nth-of-type(1)');
  act(() => { undoBtn.click(); });
  
  const titleAfterUndo = container.querySelector('[data-testid="title"]').textContent;
  assertEqual(titleAfterUndo, 'hell', 'test2: undo 한 번이 "hell"만 되돌림');
  
  act(() => { root.unmount(); });
  document.body.removeChild(container);
}

function test3_failureC_shared_reference() {
  registerTest('test3_failureC_shared_reference');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  
  act(() => {
    root.render(createElement(FailureCSharedReference, { initialDoc: { title: 'memo', body: '', tags: [] } }));
  });
  
  const addTagBtn = container.querySelector('button:nth-of-type(1)');
  act(() => { addTagBtn.click(); });
  
  const tagsAfterAdd = container.querySelector('[data-testid="tags"]').textContent;
  assertEqual(tagsAfterAdd, 'tag1', 'test3: 태그 추가 후 tags는 "tag1"');
  
  const undoBtn = container.querySelector('button:nth-of-type(2)');
  act(() => { undoBtn.click(); });
  
  const tagsAfterUndo = container.querySelector('[data-testid="tags"]').textContent;
  assertEqual(tagsAfterUndo, 'tag1', 'test3: undo 후에도 태그가 남아있음 (공유 참조 버그)');
  
  act(() => { root.unmount(); });
  document.body.removeChild(container);
}

function test4_failureD_unlimited_history() {
  registerTest('test4_failureD_unlimited_history');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  
  act(() => {
    root.render(createElement(FailureDUnlimitedHistory, { initialDoc: { title: '', body: '', tags: [] } }));
  });
  
  const input = container.querySelector('input');
  
  for (let i = 0; i < 500; i++) {
    act(() => { setInputValue(input, `title${i}`); });
  }
  
  const pastLength = parseInt(container.querySelector('[data-testid="past-length"]').textContent);
  assertEqual(pastLength, 500, 'test4: 500회 편집 후 past 길이는 500 (무제한)');
  
  act(() => { root.unmount(); });
  document.body.removeChild(container);
}

function test5_successE_future_cleared_on_new_edit() {
  registerTest('test5_successE_future_cleared_on_new_edit');
  const container = document.createElement('div');
  document.body.appendChild(container);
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
  
  const titleAfterUndo = container.querySelector('[data-testid="title"]').textContent;
  assertEqual(titleAfterUndo, '', 'test5: 2번 undo 후 title은 빈 문자열');
  
  act(() => { setInputValue(input, 'aX'); });
  
  const redoDisabled = redoBtn.disabled;
  assert(redoDisabled, 'test5: 새 입력 후 redo는 disabled');
  
  act(() => { root.unmount(); });
  document.body.removeChild(container);
}

function test6_successE_keystroke_grouping() {
  registerTest('test6_successE_keystroke_grouping');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  
  act(() => {
    root.render(createElement(MemoEditorWithHistory, { initialDoc: { title: '', body: '', tags: [] }, limit: 50 }));
  });
  
  const input = container.querySelector('[data-testid="title-input"]');
  
  act(() => { setInputValue(input, 'h'); });
  act(() => { setInputValue(input, 'he'); });
  act(() => { setInputValue(input, 'hel'); });
  act(() => { setInputValue(input, 'hell'); });
  act(() => { setInputValue(input, 'hello'); });
  
  act(() => { triggerBlur(input); });
  
  const pastLength = parseInt(container.querySelector('[data-testid="past-length"]').textContent);
  assertEqual(pastLength, 1, 'test6: 같은 group 연속 입력은 1개로 묶임');
  
  const undoBtn = container.querySelector('[data-testid="undo"]');
  act(() => { undoBtn.click(); });
  
  const titleAfterUndo = container.querySelector('[data-testid="title"]').textContent;
  assertEqual(titleAfterUndo, '', 'test6: undo 한 번이 전체를 되돌림');
  
  act(() => { root.unmount(); });
  document.body.removeChild(container);
}

function test7_successE_immutable_updates() {
  registerTest('test7_successE_immutable_updates');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  
  act(() => {
    root.render(createElement(MemoEditorWithHistory, { initialDoc: { title: 'memo', body: '', tags: [] }, limit: 50 }));
  });
  
  const addTagBtn = container.querySelector('[data-testid="add-tag"]');
  act(() => { addTagBtn.click(); });
  
  const tagsAfterAdd = container.querySelector('[data-testid="tags"]').textContent;
  assertEqual(tagsAfterAdd, 'tag1', 'test7: 태그 추가 후 tags는 "tag1"');
  
  const undoBtn = container.querySelector('[data-testid="undo"]');
  act(() => { undoBtn.click(); });
  
  const tagsAfterUndo = container.querySelector('[data-testid="tags"]').textContent;
  assertEqual(tagsAfterUndo, '', 'test7: undo 후 태그가 사라짐 (불변 갱신)');
  
  act(() => { root.unmount(); });
  document.body.removeChild(container);
}

function test8_successE_history_limit() {
  registerTest('test8_successE_history_limit');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  
  act(() => {
    root.render(createElement(MemoEditorWithHistory, { initialDoc: { title: '', body: '', tags: [] }, limit: 10 }));
  });
  
  const input = container.querySelector('[data-testid="title-input"]');
  
  for (let i = 0; i < 20; i++) {
    act(() => { setInputValue(input, `title${i}`); });
    act(() => { triggerBlur(input); });
  }
  
  const pastLength = parseInt(container.querySelector('[data-testid="past-length"]').textContent);
  assert(pastLength <= 10, 'test8: past 길이는 limit 이하');
  
  act(() => { root.unmount(); });
  document.body.removeChild(container);
}

function test9_successE_empty_past_undo_no_op() {
  registerTest('test9_successE_empty_past_undo_no_op');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  
  resetRenderCounters();
  let dispatch;
  
  act(() => {
    root.render(createElement(SimpleHistoryComponent, { 
      initialDoc: { title: 'initial', body: '', tags: [] },
      exposeDispatch: (d) => { dispatch = d; }
    }));
  });
  
  const beforeCounters = getRenderCounters();
  
  act(() => { dispatch({ type: 'undo' }); });
  
  const afterCounters = getRenderCounters();
  
  const titleAfterUndo = container.querySelector('[data-testid="title"]').textContent;
  assertEqual(titleAfterUndo, 'initial', 'test9: 빈 과거 undo는 상태 유지');
  assertEqual(afterCounters.componentRenderCount, beforeCounters.componentRenderCount + 1, 'test9: 빈 과거 undo 시 컴포넌트 +1 호출');
  assertEqual(afterCounters.childRenderCount, beforeCounters.childRenderCount, 'test9: 빈 과거 undo 시 자식 재렌더 없음');
  assertEqual(afterCounters.effectExecutionCount, beforeCounters.effectExecutionCount, 'test9: 빈 과거 undo 시 effect 재실행 없음');
  
  console.log(`test9 실측: component ${beforeCounters.componentRenderCount}→${afterCounters.componentRenderCount}, child ${beforeCounters.childRenderCount}→${afterCounters.childRenderCount}, effect ${beforeCounters.effectExecutionCount}→${afterCounters.effectExecutionCount}`);
  
  act(() => { root.unmount(); });
  document.body.removeChild(container);
}

function test9b_disabled_button_no_handler() {
  registerTest('test9b_disabled_button_no_handler');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  
  let clickCount = 0;
  const TestComp = () => {
    return createElement('button', {
      disabled: true,
      onClick: () => { clickCount++; }
    }, 'Test');
  };
  
  act(() => {
    root.render(createElement(TestComp));
  });
  
  const btn = container.querySelector('button');
  act(() => { btn.click(); });
  
  assertEqual(clickCount, 0, 'test9b: disabled 버튼 click 시 onClick 호출 안 됨');
  
  act(() => { root.unmount(); });
  document.body.removeChild(container);
}

function test10_successE_empty_future_redo_no_op() {
  registerTest('test10_successE_empty_future_redo_no_op');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  
  resetRenderCounters();
  let dispatch;
  
  act(() => {
    root.render(createElement(SimpleHistoryComponent, { 
      initialDoc: { title: 'initial', body: '', tags: [] },
      exposeDispatch: (d) => { dispatch = d; }
    }));
  });
  
  const beforeCounters = getRenderCounters();
  
  act(() => { dispatch({ type: 'redo' }); });
  
  const afterCounters = getRenderCounters();
  
  const titleAfterRedo = container.querySelector('[data-testid="title"]').textContent;
  assertEqual(titleAfterRedo, 'initial', 'test10: 빈 미래 redo는 상태 유지');
  assertEqual(afterCounters.componentRenderCount, beforeCounters.componentRenderCount + 1, 'test10: 빈 미래 redo 시 컴포넌트 +1 호출');
  assertEqual(afterCounters.childRenderCount, beforeCounters.childRenderCount, 'test10: 빈 미래 redo 시 자식 재렌더 없음');
  assertEqual(afterCounters.effectExecutionCount, beforeCounters.effectExecutionCount, 'test10: 빈 미래 redo 시 effect 재실행 없음');
  
  console.log(`test10 실측: component ${beforeCounters.componentRenderCount}→${afterCounters.componentRenderCount}, child ${beforeCounters.childRenderCount}→${afterCounters.childRenderCount}, effect ${beforeCounters.effectExecutionCount}→${afterCounters.effectExecutionCount}`);
  
  act(() => { root.unmount(); });
  document.body.removeChild(container);
}

function test11_successE_same_value_edit_ignored() {
  registerTest('test11_successE_same_value_edit_ignored');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  
  act(() => {
    root.render(createElement(MemoEditorWithHistory, { initialDoc: { title: 'same', body: '', tags: [] }, limit: 50 }));
  });
  
  const input = container.querySelector('[data-testid="title-input"]');
  
  act(() => { setInputValue(input, 'same'); });
  act(() => { input.blur(); });
  
  const pastLength = parseInt(container.querySelector('[data-testid="past-length"]').textContent);
  assertEqual(pastLength, 0, 'test11: 같은 값 edit는 기록 안 됨');
  
  act(() => { root.unmount(); });
  document.body.removeChild(container);
}

function test12_successE_unknown_action_throws() {
  registerTest('test12_successE_unknown_action_throws');
  
  let errorThrown = false;
  let errorMessage = '';
  try {
    historyReducer({ past: [], present: {}, future: [], lastGroup: null }, { type: 'unknown' });
  } catch (err) {
    errorThrown = true;
    errorMessage = err.message;
  }
  
  assert(errorThrown, 'test12: 알 수 없는 action type은 throw');
  assertEqual(errorMessage, 'Unknown action type: unknown', 'test12: 오류 메시지 고정');
}

function test13_successE_ignoring_unknown_action_comparison() {
  registerTest('test13_successE_ignoring_unknown_action_comparison');
  
  const stateBefore = {
    past: [{ title: 'old' }],
    present: { title: 'current' },
    future: [],
    lastGroup: null,
  };
  
  const stateAfter = IgnoringUnknownActionReducer(stateBefore, { type: 'unknown' });
  
  assertDeepEqual(stateAfter, stateBefore, 'test13: 조용히 무시하는 reducer는 상태 유지');
}

function test14_property_undo_redo_restore() {
  registerTest('test14_property_undo_redo_restore');
  
  let state = {
    past: [],
    present: { title: 'a', body: 'body', tags: [] },
    future: [],
    lastGroup: null,
  };
  
  state = historyReducer(state, { type: 'edit', patch: { title: 'b' } });
  state = historyReducer(state, { type: 'edit', patch: { title: 'c' } });
  state = historyReducer(state, { type: 'edit', patch: { title: 'd' } });
  
  const beforeUndo = state.present.title;
  
  state = historyReducer(state, { type: 'undo' });
  state = historyReducer(state, { type: 'undo' });
  state = historyReducer(state, { type: 'undo' });
  
  state = historyReducer(state, { type: 'redo' });
  state = historyReducer(state, { type: 'redo' });
  state = historyReducer(state, { type: 'redo' });
  
  assertEqual(state.present.title, beforeUndo, 'test14: undo n번 후 redo n번이면 present 복원');
}

function test15_property_past_length_limit() {
  registerTest('test15_property_past_length_limit');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  
  act(() => {
    root.render(createElement(MemoEditorWithHistory, { initialDoc: { title: '', body: '', tags: [] }, limit: 5 }));
  });
  
  const input = container.querySelector('[data-testid="title-input"]');
  
  for (let i = 0; i < 20; i++) {
    act(() => { setInputValue(input, `v${i}`); });
    act(() => { input.blur(); });
  }
  
  const pastLength = parseInt(container.querySelector('[data-testid="past-length"]').textContent);
  assert(pastLength <= 5, 'test15: past.length ≤ limit');
  
  act(() => { root.unmount(); });
  document.body.removeChild(container);
}

function test16_property_edit_clears_future() {
  registerTest('test16_property_edit_clears_future');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  
  act(() => {
    root.render(createElement(SimpleHistoryComponent, { initialDoc: { title: '', body: '', tags: [] } }));
  });
  
  const input = container.querySelector('[data-testid="title-input"]');
  const undoBtn = container.querySelector('[data-testid="undo"]');
  
  act(() => { setInputValue(input, 'a'); });
  act(() => { setInputValue(input, 'b'); });
  act(() => { undoBtn.click(); });
  
  const futureLengthBefore = parseInt(container.querySelector('[data-testid="future-length"]').textContent);
  assert(futureLengthBefore > 0, 'test16: undo 후 future 존재');
  
  act(() => { setInputValue(input, 'c'); });
  
  const futureLengthAfter = parseInt(container.querySelector('[data-testid="future-length"]').textContent);
  assertEqual(futureLengthAfter, 0, 'test16: edit 직후 future.length === 0');
  
  act(() => { root.unmount(); });
  document.body.removeChild(container);
}

function test17_property_sequence_1() {
  registerTest('test17_property_sequence_1');
  
  let state = {
    past: [],
    present: { count: 0 },
    future: [],
    lastGroup: null,
  };
  
  const actions = [
    { type: 'edit', patch: { count: 1 } },
    { type: 'edit', patch: { count: 2 } },
    { type: 'undo' },
    { type: 'edit', patch: { count: 3 } },
    { type: 'undo' },
    { type: 'redo' },
  ];
  
  for (const action of actions) {
    state = historyReducer(state, action);
  }
  
  assertEqual(state.present.count, 3, 'test17: 고정 시퀀스 1 결과 검증');
  assertEqual(state.future.length, 0, 'test17: 시퀀스 1 future 비어있음');
}

function test18_property_sequence_2() {
  registerTest('test18_property_sequence_2');
  
  let state = {
    past: [],
    present: { x: 'start' },
    future: [],
    lastGroup: null,
  };
  
  const actions = [
    { type: 'edit', patch: { x: 'a' }, group: 'g1' },
    { type: 'edit', patch: { x: 'b' }, group: 'g1' },
    { type: 'edit', patch: { x: 'c' }, group: 'g2' },
    { type: 'commit' },
    { type: 'edit', patch: { x: 'd' }, group: 'g2' },
    { type: 'undo' },
    { type: 'undo' },
  ];
  
  for (const action of actions) {
    state = historyReducer(state, action);
  }
  
  assertEqual(state.present.x, 'b', 'test18: 고정 시퀀스 2 결과 검증');
}

function test19_property_sequence_3() {
  registerTest('test19_property_sequence_3');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  
  act(() => {
    root.render(createElement(MemoEditorWithHistory, { initialDoc: { title: '', body: '', tags: [] }, limit: 3 }));
  });
  
  const input = container.querySelector('[data-testid="title-input"]');
  const undoBtn = container.querySelector('[data-testid="undo"]');
  
  for (let i = 1; i <= 10; i++) {
    act(() => { setInputValue(input, `v${i}`); });
    act(() => { triggerBlur(input); });
  }
  
  const pastLength = parseInt(container.querySelector('[data-testid="past-length"]').textContent);
  assert(pastLength <= 3, 'test19: 10회 편집 후 past ≤ 3');
  
  for (let i = 0; i < 3; i++) {
    if (!undoBtn.disabled) {
      act(() => { undoBtn.click(); });
    }
  }
  
  const titleAfter = container.querySelector('[data-testid="title"]').textContent;
  assert(titleAfter === 'v7', 'test19: limit=3이면 v7까지만 되돌릴 수 있음 (v8,v9,v10 과거만 유지)');
  
  act(() => { root.unmount(); });
  document.body.removeChild(container);
}

function test20_reset_action() {
  registerTest('test20_reset_action');
  
  let state = {
    past: [{ x: 1 }],
    present: { x: 2 },
    future: [{ x: 3 }],
    lastGroup: 'g',
  };
  
  state = historyReducer(state, { type: 'reset', initialState: { x: 0 } });
  
  assertEqual(state.present.x, 0, 'test20: reset은 present를 초기 상태로');
  assertEqual(state.past.length, 0, 'test20: reset은 past를 비움');
  assertEqual(state.future.length, 0, 'test20: reset은 future를 비움');
}

function test21_commit_breaks_grouping() {
  registerTest('test21_commit_breaks_grouping');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  
  act(() => {
    root.render(createElement(MemoEditorWithHistory, { initialDoc: { title: '', body: '', tags: [] }, limit: 50 }));
  });
  
  const titleInput = container.querySelector('[data-testid="title-input"]');
  
  act(() => { setInputValue(titleInput, 'a'); });
  act(() => { triggerBlur(titleInput); });
  
  act(() => { setInputValue(titleInput, 'ab'); });
  
  const pastLength = parseInt(container.querySelector('[data-testid="past-length"]').textContent);
  assertEqual(pastLength, 2, 'test21: commit 후 새 edit는 별도 항목');
  
  act(() => { root.unmount(); });
  document.body.removeChild(container);
}

function test22_different_group_separate_history() {
  registerTest('test22_different_group_separate_history');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  
  act(() => {
    root.render(createElement(MemoEditorWithHistory, { initialDoc: { title: '', body: '', tags: [] }, limit: 50 }));
  });
  
  const titleInput = container.querySelector('[data-testid="title-input"]');
  const bodyTextarea = container.querySelector('[data-testid="body-textarea"]');
  
  act(() => { setInputValue(titleInput, 'title1'); });
  act(() => { setTextareaValue(bodyTextarea, 'body1'); });
  act(() => { setInputValue(titleInput, 'title2'); });
  
  const pastLength = parseInt(container.querySelector('[data-testid="past-length"]').textContent);
  assertEqual(pastLength, 3, 'test22: 다른 group은 별도 항목');
  
  act(() => { root.unmount(); });
  document.body.removeChild(container);
}

function test23_invalid_limit_throws() {
  registerTest('test23_invalid_limit_throws');
  
  let errorThrown = false;
  try {
    const container = document.createElement('div');
    const root = createRoot(container);
    act(() => {
      root.render(createElement(MemoEditorWithHistory, { initialDoc: { title: '', body: '', tags: [] }, limit: 0 }));
    });
    act(() => { root.unmount(); });
  } catch (err) {
    errorThrown = true;
    assert(err.message.includes('limit must be a positive integer'), 'test23: limit 오류 메시지');
  }
  
  assert(errorThrown, 'test23: limit ≤ 0은 RangeError');
}

function test24_invalid_limit_non_integer_throws() {
  registerTest('test24_invalid_limit_non_integer_throws');
  
  let errorThrown = false;
  try {
    const container = document.createElement('div');
    const root = createRoot(container);
    act(() => {
      root.render(createElement(MemoEditorWithHistory, { initialDoc: { title: '', body: '', tags: [] }, limit: 2.5 }));
    });
    act(() => { root.unmount(); });
  } catch (err) {
    errorThrown = true;
  }
  
  assert(errorThrown, 'test24: 정수 아닌 limit은 RangeError');
}

function test25_body_grouping() {
  registerTest('test25_body_grouping');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  
  act(() => {
    root.render(createElement(MemoEditorWithHistory, { initialDoc: { title: '', body: '', tags: [] }, limit: 50 }));
  });
  
  const bodyTextarea = container.querySelector('[data-testid="body-textarea"]');
  
  act(() => { setTextareaValue(bodyTextarea, 'line1'); });
  act(() => { setTextareaValue(bodyTextarea, 'line1\nline2'); });
  
  const pastLength = parseInt(container.querySelector('[data-testid="past-length"]').textContent);
  assertEqual(pastLength, 1, 'test25: body의 같은 group 연속 입력도 묶임');
  
  act(() => { root.unmount(); });
  document.body.removeChild(container);
}

function test26_multiple_undo_redo_cycles() {
  registerTest('test26_multiple_undo_redo_cycles');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  
  act(() => {
    root.render(createElement(SimpleHistoryComponent, { initialDoc: { title: '', body: '', tags: [] } }));
  });
  
  const input = container.querySelector('[data-testid="title-input"]');
  const undoBtn = container.querySelector('[data-testid="undo"]');
  const redoBtn = container.querySelector('[data-testid="redo"]');
  
  act(() => { setInputValue(input, 'a'); });
  act(() => { setInputValue(input, 'b'); });
  act(() => { setInputValue(input, 'c'); });
  
  act(() => { undoBtn.click(); });
  act(() => { undoBtn.click(); });
  act(() => { redoBtn.click(); });
  act(() => { undoBtn.click(); });
  act(() => { redoBtn.click(); });
  
  const title = container.querySelector('[data-testid="title"]').textContent;
  assertEqual(title, 'b', 'test26: 여러 undo/redo 사이클 검증');
  
  act(() => { root.unmount(); });
  document.body.removeChild(container);
}

function test27_add_tag_creates_history() {
  registerTest('test27_add_tag_creates_history');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  
  act(() => {
    root.render(createElement(MemoEditorWithHistory, { initialDoc: { title: '', body: '', tags: [] }, limit: 50 }));
  });
  
  const addTagBtn = container.querySelector('[data-testid="add-tag"]');
  const undoBtn = container.querySelector('[data-testid="undo"]');
  
  act(() => { addTagBtn.click(); });
  
  const tags = container.querySelector('[data-testid="tags"]').textContent;
  assertEqual(tags, 'tag1', 'test27: 태그 추가');
  
  act(() => { undoBtn.click(); });
  
  const tagsAfterUndo = container.querySelector('[data-testid="tags"]').textContent;
  assertEqual(tagsAfterUndo, '', 'test27: 태그 추가 undo');
  
  act(() => { root.unmount(); });
  document.body.removeChild(container);
}

function test28_limit_actual_enforcement() {
  registerTest('test28_limit_actual_enforcement');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  
  act(() => {
    root.render(createElement(MemoEditorWithHistory, { initialDoc: { title: '', body: '', tags: [] }, limit: 3 }));
  });
  
  const input = container.querySelector('[data-testid="title-input"]');
  const undoBtn = container.querySelector('[data-testid="undo"]');
  
  for (let i = 1; i <= 10; i++) {
    act(() => { setInputValue(input, `v${i}`); });
    act(() => { triggerBlur(input); });
  }
  
  act(() => { undoBtn.click(); });
  act(() => { undoBtn.click(); });
  act(() => { undoBtn.click(); });
  
  const title = container.querySelector('[data-testid="title"]').textContent;
  assertEqual(title, 'v7', 'test28: limit=3이면 v7까지만 되돌릴 수 있음');
  assert(undoBtn.disabled, 'test28: 3번 undo 후 버튼 disabled');
  
  act(() => { root.unmount(); });
  document.body.removeChild(container);
}

function test29_reducer_limit_property() {
  registerTest('test29_reducer_limit_property');
  
  let state = {
    past: [],
    present: { count: 0 },
    future: [],
    lastGroup: null,
    limit: 3,
  };
  
  for (let i = 1; i <= 10; i++) {
    state = historyReducer(state, { type: 'edit', patch: { count: i } });
  }
  
  assert(state.past.length <= 3, 'test29: reducer 수준에서 past.length ≤ limit');
  assertEqual(state.past.length, 3, 'test29: 10회 edit 후 past.length === 3');
}

function test30_redo_respects_limit() {
  registerTest('test30_redo_respects_limit');
  
  let state = {
    past: [],
    present: { count: 0 },
    future: [],
    lastGroup: null,
    limit: 3,
  };
  
  for (let i = 1; i <= 5; i++) {
    state = historyReducer(state, { type: 'edit', patch: { count: i } });
  }
  
  for (let i = 0; i < 5; i++) {
    state = historyReducer(state, { type: 'undo' });
  }
  
  for (let i = 0; i < 5; i++) {
    state = historyReducer(state, { type: 'redo' });
  }
  
  assert(state.past.length <= 3, 'test30: redo 경로로도 past.length ≤ limit');
}

function test31_boundary_undo_identity() {
  registerTest('test31_boundary_undo_identity');
  
  const state = {
    past: [],
    present: { count: 0 },
    future: [],
    lastGroup: null,
    limit: 50,
  };
  
  const newState = historyReducer(state, { type: 'undo' });
  assert(newState === state, 'test31: 빈 과거 undo는 같은 state 객체 반환');
}

function test32_boundary_redo_identity() {
  registerTest('test32_boundary_redo_identity');
  
  const state = {
    past: [{ count: 0 }],
    present: { count: 1 },
    future: [],
    lastGroup: null,
    limit: 50,
  };
  
  const newState = historyReducer(state, { type: 'redo' });
  assert(newState === state, 'test32: 빈 미래 redo는 같은 state 객체 반환');
}

function test33_reset_undefined_initial() {
  registerTest('test33_reset_undefined_initial');
  
  let errorThrown = false;
  let errorMessage = '';
  try {
    historyReducer({ past: [], present: {}, future: [], lastGroup: null, limit: 50 }, { type: 'reset' });
  } catch (err) {
    errorThrown = true;
    errorMessage = err.message;
  }
  
  assert(errorThrown, 'test33: reset with undefined initialState throws');
  assertEqual(errorMessage, 'reset action requires initialState', 'test33: 오류 메시지 고정');
}

function test34_commit_no_op_when_null() {
  registerTest('test34_commit_no_op_when_null');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  
  resetRenderCounters();
  let dispatch;
  
  act(() => {
    root.render(createElement(SimpleHistoryComponent, { 
      initialDoc: { title: 'test', body: '', tags: [] },
      exposeDispatch: (d) => { dispatch = d; }
    }));
  });
  
  const beforeCounters = getRenderCounters();
  
  act(() => { dispatch({ type: 'commit' }); });
  
  const afterCounters = getRenderCounters();
  
  assertEqual(afterCounters.componentRenderCount, beforeCounters.componentRenderCount + 1, 'test34: commit (lastGroup null) 컴포넌트 +1');
  assertEqual(afterCounters.childRenderCount, beforeCounters.childRenderCount, 'test34: commit (lastGroup null) 자식 재렌더 없음');
  assertEqual(afterCounters.effectExecutionCount, beforeCounters.effectExecutionCount, 'test34: commit (lastGroup null) effect 재실행 없음');
  
  act(() => { root.unmount(); });
  document.body.removeChild(container);
}

function test35_same_value_edit_no_child_effect() {
  registerTest('test35_same_value_edit_no_child_effect');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  
  resetRenderCounters();
  let dispatch;
  
  act(() => {
    root.render(createElement(SimpleHistoryComponent, { 
      initialDoc: { title: 'same', body: '', tags: [] },
      exposeDispatch: (d) => { dispatch = d; }
    }));
  });
  
  const beforeCounters = getRenderCounters();
  
  act(() => { dispatch({ type: 'edit', patch: { title: 'same' } }); });
  
  const afterCounters = getRenderCounters();
  
  assertEqual(afterCounters.componentRenderCount, beforeCounters.componentRenderCount + 1, 'test35: 같은 값 edit 컴포넌트 +1');
  assertEqual(afterCounters.childRenderCount, beforeCounters.childRenderCount, 'test35: 같은 값 edit 자식 재렌더 없음');
  assertEqual(afterCounters.effectExecutionCount, beforeCounters.effectExecutionCount, 'test35: 같은 값 edit effect 재실행 없음');
  
  act(() => { root.unmount(); });
  document.body.removeChild(container);
}

function test36_boundary_undo_mutation_check() {
  registerTest('test36_boundary_undo_mutation_check');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  
  resetRenderCounters();
  let dispatch;
  
  act(() => {
    root.render(createElement(SimpleHistoryComponent, { 
      initialDoc: { title: 'test', body: '', tags: [] },
      exposeDispatch: (d) => { dispatch = d; }
    }));
  });
  
  const beforeChildCount = getRenderCounters().childRenderCount;
  const beforeEffectCount = getRenderCounters().effectExecutionCount;
  
  act(() => { dispatch({ type: 'undo' }); });
  
  const afterChildCount = getRenderCounters().childRenderCount;
  const afterEffectCount = getRenderCounters().effectExecutionCount;
  
  assertEqual(afterChildCount, beforeChildCount, 'test36: 뮤테이션 체크 - 경계 undo 시 자식 재렌더 없어야 함');
  assertEqual(afterEffectCount, beforeEffectCount, 'test36: 뮤테이션 체크 - 경계 undo 시 effect 재실행 없어야 함');
  
  act(() => { root.unmount(); });
  document.body.removeChild(container);
}

console.log('\n=== Running Tests ===\n');

test1_failureA_future_not_cleared();
test2_failureB_every_keystroke();
test3_failureC_shared_reference();
test4_failureD_unlimited_history();
test5_successE_future_cleared_on_new_edit();
test6_successE_keystroke_grouping();
test7_successE_immutable_updates();
test8_successE_history_limit();
test9_successE_empty_past_undo_no_op();
test9b_disabled_button_no_handler();
test10_successE_empty_future_redo_no_op();
test11_successE_same_value_edit_ignored();
test12_successE_unknown_action_throws();
test13_successE_ignoring_unknown_action_comparison();
test14_property_undo_redo_restore();
test15_property_past_length_limit();
test16_property_edit_clears_future();
test17_property_sequence_1();
test18_property_sequence_2();
test19_property_sequence_3();
test20_reset_action();
test21_commit_breaks_grouping();
test22_different_group_separate_history();
test23_invalid_limit_throws();
test24_invalid_limit_non_integer_throws();
test25_body_grouping();
test26_multiple_undo_redo_cycles();
test27_add_tag_creates_history();
test28_limit_actual_enforcement();
test29_reducer_limit_property();
test30_redo_respects_limit();
test31_boundary_undo_identity();
test32_boundary_redo_identity();
test33_reset_undefined_initial();
test34_commit_no_op_when_null();
test35_same_value_edit_no_child_effect();
test36_boundary_undo_mutation_check();

const { results, failedTests } = getTestResults();
const passCount = results.filter(r => r.startsWith('PASS')).length;
const failCount = results.filter(r => r.startsWith('FAIL')).length;

console.log(`\n=== Test Summary ===`);
console.log(`PASS ${passCount} FAIL ${failCount}`);

if (failedTests > 0) {
  process.exit(1);
}
