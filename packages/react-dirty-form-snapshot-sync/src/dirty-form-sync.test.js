process.env.NODE_ENV = 'development';

import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { act, createElement, StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BooleanFlagDirtyForm,
  MutableSnapshotRefForm,
  PropOverwriteDirtyForm,
  NaiveJsonStringifyDirtyForm,
  SafeDirtyFormSync,
  cloneFormSnapshot,
  normalizeFormSnapshot,
  areFormSnapshotsEqual,
} from './dirty-form-sync.js';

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

let passCount = 0;
let failCount = 0;
let assertionCount = 0;
let unexpectedConsoleErrors = [];
const originalConsoleError = console.error;

console.error = (...args) => {
  const text = args.map(String).join(' ');
  if (text.startsWith('FAIL:')) {
    originalConsoleError(...args);
    return;
  }
  unexpectedConsoleErrors.push(text);
  originalConsoleError(...args);
};

function recordPass(message) {
  assertionCount += 1;
  passCount += 1;
  console.log(`PASS: ${message}`);
}

function recordFail(message, detail) {
  assertionCount += 1;
  failCount += 1;
  console.error(`FAIL: ${message}`);
  if (detail) {
    console.error(`   ${detail}`);
  }
}

function check(condition, message) {
  if (condition) {
    recordPass(message);
  } else {
    recordFail(message);
  }
}

function checkEqual(actual, expected, message) {
  if (Object.is(actual, expected)) {
    recordPass(message);
  } else {
    recordFail(message, `Expected: ${expected} / Actual: ${actual}`);
  }
}

function checkDeepEqual(actual, expected, message) {
  try {
    assert.deepEqual(actual, expected);
    recordPass(message);
  } catch {
    recordFail(
      message,
      `Expected: ${JSON.stringify(expected)} / Actual: ${JSON.stringify(actual)}`
    );
  }
}

function printTestHeader(title) {
  console.log(`\n${'='.repeat(60)}`);
  console.log(title);
  console.log('='.repeat(60));
}

function createInitialValues(overrides = {}) {
  return {
    title: 'Draft',
    bio: 'Hello',
    tags: ['alpha'],
    notifications: { email: true },
    ...overrides,
  };
}

function text(container, testId) {
  const node = container.querySelector(`[data-testid="${testId}"]`);
  return node ? node.textContent : null;
}

function attr(container, name) {
  const form = container.querySelector('[data-testid="dirty-form"]');
  return form ? form.getAttribute(name) : null;
}

function countBeforeUnloadListeners() {
  return dom.window.getEventListeners
    ? (dom.window.getEventListeners(dom.window).beforeunload || []).length
    : null;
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
    async rerender(next) {
      await act(async () => {
        root.render(next);
      });
    },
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

function getReactProps(element) {
  const key = Object.keys(element).find((name) => name.startsWith('__reactProps$'));
  if (!key) {
    throw new Error('React props not found on element');
  }
  return element[key];
}

async function setInputValue(input, value) {
  await act(async () => {
    const props = getReactProps(input);
    props.onChange({ target: { value }, currentTarget: { value } });
  });
}

async function setCheckboxValue(input, checked) {
  await act(async () => {
    const props = getReactProps(input);
    props.onChange({ target: { checked }, currentTarget: { checked } });
  });
}

async function click(button) {
  await act(async () => {
    const props = getReactProps(button);
    if (typeof props.onClick === 'function') {
      // async onClick(save)는 완료를 기다리지 않는다. 시작 시점 setState만 flush한다.
      void props.onClick({
        preventDefault() {},
        stopPropagation() {},
      });
      return;
    }
    button.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  });
}

function fireBeforeUnload() {
  const event = new dom.window.Event('beforeunload', { cancelable: true });
  Object.defineProperty(event, 'returnValue', {
    configurable: true,
    writable: true,
    value: undefined,
  });
  const defaultPreventedBefore = event.defaultPrevented;
  dom.window.dispatchEvent(event);
  return { event, defaultPreventedBefore };
}

async function test01_clone_normalize_equal_helpers() {
  printTestHeader('테스트 1: clone/normalize/equal 헬퍼');
  const source = createInitialValues({ extra: undefined, nested: { z: 1, a: 2 } });
  const cloned = cloneFormSnapshot(source);
  check(cloned !== source, 'cloneFormSnapshot은 새 객체 참조를 반환');
  check(cloned.notifications !== source.notifications, 'nested 객체도 깊은 복사');
  cloned.title = 'Changed';
  checkEqual(source.title, 'Draft', 'clone 변경이 원본 title에 영향 없음');
  const normalized = normalizeFormSnapshot({
    b: 2,
    a: 1,
    skip: undefined,
    tags: ['x', 'y'],
    notifications: { email: true, unused: undefined },
  });
  checkDeepEqual(
    Object.keys(normalized),
    ['a', 'b', 'notifications', 'tags'],
    'normalize는 undefined 키를 제거하고 키를 정렬'
  );
  checkDeepEqual(normalized.tags, ['x', 'y'], '배열 순서는 유지');
  check(!Object.prototype.hasOwnProperty.call(normalized.notifications, 'unused'), 'nested undefined 키 제거');
  check(
    areFormSnapshotsEqual({ a: 1, b: 2 }, { b: 2, a: 1 }),
    '키 순서가 달라도 equal'
  );
  check(
    areFormSnapshotsEqual({ a: 1, b: undefined }, { a: 1 }),
    'undefined 키와 생략 키는 equal'
  );
  check(
    !areFormSnapshotsEqual({ tags: ['a', 'b'] }, { tags: ['b', 'a'] }),
    '배열 순서 차이는 equal이 아님'
  );
  checkEqual(normalizeFormSnapshot(null), null, 'null 정규화');
  checkEqual(normalizeFormSnapshot(42), 42, '원시값 정규화');
}

async function test02_boolean_flag_stays_dirty_after_revert() {
  printTestHeader('테스트 2: BooleanFlagDirtyForm - 되돌린 뒤에도 dirty');
  const initialValues = createInitialValues();
  const { container, unmount } = await mount(
    createElement(BooleanFlagDirtyForm, { initialValues })
  );
  checkEqual(text(container, 'is-dirty'), 'false', '초기 isDirty false');
  await setInputValue(container.querySelector('[data-testid="title-input"]'), 'Edited');
  checkEqual(text(container, 'is-dirty'), 'true', '편집 후 isDirty true');
  await click(container.querySelector('[data-testid="revert-title"]'));
  checkEqual(text(container, 'draft-title'), 'Draft', 'title은 초기값으로 복귀');
  checkEqual(text(container, 'is-dirty'), 'true', '되돌린 뒤에도 boolean flag dirty 유지 (버그)');
  await unmount();
}

async function test03_mutable_ref_corrupts_baseline() {
  printTestHeader('테스트 3: MutableSnapshotRefForm - baseline 오염으로 dirty false');
  const initialValues = createInitialValues();
  const { container, unmount } = await mount(
    createElement(MutableSnapshotRefForm, { initialValues })
  );
  checkEqual(text(container, 'is-dirty'), 'false', '초기 isDirty false');
  await click(container.querySelector('[data-testid="mutate-email"]'));
  checkEqual(text(container, 'draft-email'), 'false', 'email이 토글됨');
  checkEqual(initialValues.notifications.email, false, '원본 initialValues.email이 제자리 변경됨');
  checkEqual(text(container, 'is-dirty'), 'false', 'baseline 오염으로 isDirty가 false (버그)');
  await click(container.querySelector('[data-testid="mutate-tags"]'));
  checkEqual(text(container, 'draft-tags'), 'alpha,tag-2', 'tags push 반영');
  checkDeepEqual(initialValues.tags, ['alpha', 'tag-2'], '원본 tags 배열이 오염됨');
  checkEqual(text(container, 'is-dirty'), 'false', 'tags 편집 후에도 isDirty false (버그)');
  await unmount();
}

function PropOverwriteHost({ recordId, titleSeed }) {
  const [seed, setSeed] = useState(titleSeed);
  return createElement(
    'div',
    null,
    createElement(PropOverwriteDirtyForm, {
      recordId,
      initialValues: createInitialValues({ title: seed }),
    }),
    createElement('button', {
      type: 'button',
      'data-testid': 'bump-seed',
      onClick: () => {
        setSeed((value) => `${value}!`);
      },
    })
  );
}

async function test04_prop_overwrite_wipes_draft_on_inline_rerender() {
  printTestHeader('테스트 4: PropOverwriteDirtyForm - inline initialValues로 편집 소실');
  const { container, unmount } = await mount(
    createElement(PropOverwriteHost, { recordId: 'r1', titleSeed: 'Draft' })
  );
  await setInputValue(container.querySelector('[data-testid="title-input"]'), 'Keep me');
  checkEqual(text(container, 'draft-title'), 'Keep me', '사용자 편집 반영');
  checkEqual(text(container, 'is-dirty'), 'true', '편집 후 dirty');
  await click(container.querySelector('[data-testid="bump-seed"]'));
  checkEqual(text(container, 'draft-title'), 'Draft!', '새 inline initialValues로 draft 덮어씀 (버그)');
  checkEqual(text(container, 'is-dirty'), 'false', '덮어쓴 뒤 clean으로 보임 (버그)');
  await unmount();
}

async function test05_naive_json_key_order_and_undefined() {
  printTestHeader('테스트 5: NaiveJsonStringifyDirtyForm - 키 순서/undefined 오탐');
  const baseline = { title: 'A', bio: 'B' };
  const sameDifferentOrder = { bio: 'B', title: 'A' };
  check(
    JSON.stringify(baseline) !== JSON.stringify(sameDifferentOrder),
    'JSON.stringify는 키 순서에 민감 (오탐 조건)'
  );
  check(
    areFormSnapshotsEqual(baseline, sameDifferentOrder),
    '정규화 equal은 키 순서 무시'
  );
  const withUndefined = { title: 'A', bio: 'B', ghost: undefined };
  const omitted = { title: 'A', bio: 'B' };
  check(
    Object.keys(withUndefined).includes('ghost') && !Object.keys(omitted).includes('ghost'),
    'Object.keys는 undefined 키와 생략 키를 다르게 본다'
  );
  check(
    JSON.stringify([1, undefined]) !== JSON.stringify([1]),
    'JSON.stringify는 배열 undefined를 null로 바꿔 생략과 달라진다'
  );
  check(
    areFormSnapshotsEqual(withUndefined, omitted),
    '정규화 equal은 undefined 키와 생략을 같게 취급'
  );
  const { container, unmount } = await mount(
    createElement(NaiveJsonStringifyDirtyForm, {
      initialValues: baseline,
      onSave: async () => {},
    })
  );
  checkEqual(text(container, 'is-dirty'), 'false', '초기 naive dirty false');
  await unmount();
}

async function test06_naive_json_loses_mid_save_edits() {
  printTestHeader('테스트 6: NaiveJsonStringifyDirtyForm - 저장 중 편집을 clean 처리');
  let resolveSave;
  const pending = new Promise((resolve) => {
    resolveSave = resolve;
  });
  const { container, unmount } = await mount(
    createElement(NaiveJsonStringifyDirtyForm, {
      initialValues: createInitialValues(),
      onSave: async () => pending,
    })
  );
  await setInputValue(container.querySelector('[data-testid="title-input"]'), 'First');
  checkEqual(text(container, 'is-dirty'), 'true', '저장 전 dirty');
  await click(container.querySelector('[data-testid="save-button"]'));
  checkEqual(text(container, 'is-saving'), 'true', '저장 중 isSaving true');
  await setInputValue(container.querySelector('[data-testid="title-input"]'), 'Second');
  checkEqual(text(container, 'draft-title'), 'Second', '저장 중 추가 편집 반영');
  await act(async () => {
    resolveSave();
    await pending;
  });
  await act(async () => {});
  checkEqual(text(container, 'is-saving'), 'false', '저장 완료');
  checkEqual(text(container, 'draft-title'), 'Second', '최신 draft는 Second');
  checkEqual(text(container, 'is-dirty'), 'false', '저장 완료 후 mid-save 편집이 clean으로 처리됨 (버그)');
  await unmount();
}

function SafeHost({ recordId, serverVersion, titleSeed, onSave }) {
  const [seed, setSeed] = useState(titleSeed);
  return createElement(
    'div',
    null,
    createElement(SafeDirtyFormSync, {
      recordId,
      serverVersion,
      initialValues: createInitialValues({ title: seed }),
      onSave,
    }),
    createElement('button', {
      type: 'button',
      'data-testid': 'bump-seed',
      onClick: () => {
        setSeed((value) => `${value}!`);
      },
    })
  );
}

async function test07_safe_initial_clean_and_edit_dirty() {
  printTestHeader('테스트 7: SafeDirtyFormSync - 초기 clean / 편집 dirty');
  const { container, unmount } = await mount(
    createElement(SafeDirtyFormSync, {
      recordId: 'r1',
      initialValues: createInitialValues(),
      onSave: async () => {},
    })
  );
  checkEqual(text(container, 'is-dirty'), 'false', '초기 isDirty false');
  checkEqual(attr(container, 'data-dirty'), 'false', 'data-dirty false');
  await setInputValue(container.querySelector('[data-testid="title-input"]'), 'Edited');
  checkEqual(text(container, 'is-dirty'), 'true', 'title 편집 후 dirty');
  checkEqual(text(container, 'draft-title'), 'Edited', 'draft title 반영');
  await unmount();
}

async function test08_safe_revert_scalar_nested_and_tags() {
  printTestHeader('테스트 8: SafeDirtyFormSync - 스칼라/중첩/태그 되돌리기');
  const { container, unmount } = await mount(
    createElement(SafeDirtyFormSync, {
      recordId: 'r1',
      initialValues: createInitialValues(),
      onSave: async () => {},
    })
  );
  await setInputValue(container.querySelector('[data-testid="title-input"]'), 'Temp');
  checkEqual(text(container, 'is-dirty'), 'true', 'title 편집 dirty');
  await setInputValue(container.querySelector('[data-testid="title-input"]'), 'Draft');
  checkEqual(text(container, 'is-dirty'), 'false', 'title 되돌리면 clean');
  await setInputValue(container.querySelector('[data-testid="bio-input"]'), 'Changed bio');
  checkEqual(text(container, 'is-dirty'), 'true', 'bio 편집 dirty');
  await setInputValue(container.querySelector('[data-testid="bio-input"]'), 'Hello');
  checkEqual(text(container, 'is-dirty'), 'false', 'bio 되돌리면 clean');
  await setCheckboxValue(container.querySelector('[data-testid="email-input"]'), false);
  checkEqual(text(container, 'draft-email'), 'false', 'email false');
  checkEqual(text(container, 'is-dirty'), 'true', 'email 토글 dirty');
  await setCheckboxValue(container.querySelector('[data-testid="email-input"]'), true);
  checkEqual(text(container, 'draft-email'), 'true', 'email 복원');
  checkEqual(text(container, 'is-dirty'), 'false', 'email 되돌리면 clean');
  await click(container.querySelector('[data-testid="add-tag"]'));
  checkEqual(text(container, 'draft-tags'), 'alpha,tag-2', 'tag 추가');
  checkEqual(text(container, 'is-dirty'), 'true', 'tag 추가 dirty');
  await click(container.querySelector('[data-testid="remove-tag"]'));
  checkEqual(text(container, 'draft-tags'), 'alpha', 'tag 제거로 원복');
  checkEqual(text(container, 'is-dirty'), 'false', 'tag 되돌리면 clean');
  await unmount();
}

async function test09_safe_immutable_isolation_from_external_mutation() {
  printTestHeader('테스트 9: SafeDirtyFormSync - 외부 initialValues 변이 격리');
  const initialValues = createInitialValues();
  const { container, unmount } = await mount(
    createElement(SafeDirtyFormSync, {
      recordId: 'r1',
      initialValues,
      onSave: async () => {},
    })
  );
  initialValues.title = 'Hacked';
  initialValues.tags.push('evil');
  initialValues.notifications.email = false;
  checkEqual(text(container, 'draft-title'), 'Draft', '외부 title 변이가 draft에 영향 없음');
  checkEqual(text(container, 'draft-tags'), 'alpha', '외부 tags push가 draft에 영향 없음');
  checkEqual(text(container, 'draft-email'), 'true', '외부 email 변이가 draft에 영향 없음');
  checkEqual(text(container, 'is-dirty'), 'false', '외부 변이만으로는 dirty 되지 않음');
  await unmount();
}

async function test10_safe_key_order_and_undefined_equivalence() {
  printTestHeader('테스트 10: SafeDirtyFormSync - 키 순서/undefined 동등성');
  const initialValues = {
    bio: 'Hello',
    title: 'Draft',
    tags: ['alpha'],
    notifications: { email: true },
    ghost: undefined,
  };
  const { container, unmount } = await mount(
    createElement(SafeDirtyFormSync, {
      recordId: 'r1',
      initialValues,
      onSave: async () => {},
    })
  );
  checkEqual(text(container, 'is-dirty'), 'false', '키 순서/undefined가 달라도 초기 clean');
  await setInputValue(container.querySelector('[data-testid="title-input"]'), 'X');
  checkEqual(text(container, 'is-dirty'), 'true', '실제 값 변경 시 dirty');
  await setInputValue(container.querySelector('[data-testid="title-input"]'), 'Draft');
  checkEqual(text(container, 'is-dirty'), 'false', '값 복원 시 clean (stringify 오탐 없음)');
  await unmount();
}

async function test11_safe_preserves_draft_on_inline_initial_values_rerender() {
  printTestHeader('테스트 11: SafeDirtyFormSync - 같은 recordId inline rerender 보존');
  const { container, unmount } = await mount(
    createElement(SafeHost, {
      recordId: 'r1',
      titleSeed: 'Draft',
      onSave: async () => {},
    })
  );
  await setInputValue(container.querySelector('[data-testid="title-input"]'), 'Keep me');
  checkEqual(text(container, 'is-dirty'), 'true', '편집 dirty');
  await click(container.querySelector('[data-testid="bump-seed"]'));
  checkEqual(text(container, 'draft-title'), 'Keep me', '같은 recordId면 draft 유지');
  checkEqual(text(container, 'is-dirty'), 'true', 'inline initialValues 변경 후에도 dirty 유지');
  await unmount();
}

async function test12_safe_record_id_switch_resets() {
  printTestHeader('테스트 12: SafeDirtyFormSync - recordId 전환 시 재초기화');
  const { container, root, unmount } = await mount(
    createElement(SafeDirtyFormSync, {
      recordId: 'r1',
      initialValues: createInitialValues({ title: 'One' }),
      onSave: async () => {},
    })
  );
  await setInputValue(container.querySelector('[data-testid="title-input"]'), 'Edited One');
  checkEqual(text(container, 'is-dirty'), 'true', '전환 전 dirty');
  await act(async () => {
    root.render(
      createElement(SafeDirtyFormSync, {
        recordId: 'r2',
        initialValues: createInitialValues({ title: 'Two' }),
        onSave: async () => {},
      })
    );
  });
  checkEqual(text(container, 'draft-title'), 'Two', 'recordId 변경 시 새 draft');
  checkEqual(text(container, 'is-dirty'), 'false', 'recordId 변경 후 clean');
  checkEqual(attr(container, 'data-record-id'), 'r2', 'recordId 속성 갱신');
  await unmount();
}

async function test13_safe_explicit_reset() {
  printTestHeader('테스트 13: SafeDirtyFormSync - explicit reset');
  const { container, unmount } = await mount(
    createElement(SafeDirtyFormSync, {
      recordId: 'r1',
      initialValues: createInitialValues(),
      onSave: async () => {},
    })
  );
  await setInputValue(container.querySelector('[data-testid="title-input"]'), 'Temp');
  await click(container.querySelector('[data-testid="add-tag"]'));
  checkEqual(text(container, 'is-dirty'), 'true', 'reset 전 dirty');
  await click(container.querySelector('[data-testid="reset-button"]'));
  checkEqual(text(container, 'draft-title'), 'Draft', 'reset 후 title 복원');
  checkEqual(text(container, 'draft-tags'), 'alpha', 'reset 후 tags 복원');
  checkEqual(text(container, 'is-dirty'), 'false', 'reset 후 clean');
  await unmount();
}

async function test14_safe_async_save_success_clean() {
  printTestHeader('테스트 14: SafeDirtyFormSync - 비동기 저장 성공 후 clean');
  const saved = [];
  const { container, unmount } = await mount(
    createElement(SafeDirtyFormSync, {
      recordId: 'r1',
      initialValues: createInitialValues(),
      onSave: async (snapshot) => {
        saved.push(snapshot);
      },
    })
  );
  await setInputValue(container.querySelector('[data-testid="title-input"]'), 'Saved');
  await click(container.querySelector('[data-testid="save-button"]'));
  await act(async () => {});
  checkEqual(saved.length, 1, 'onSave 1회 호출');
  checkEqual(saved[0].title, 'Saved', 'submittedSnapshot title 전달');
  checkEqual(text(container, 'is-dirty'), 'false', '저장 성공 후 clean');
  checkEqual(text(container, 'is-saving'), 'false', '저장 후 isSaving false');
  checkEqual(text(container, 'save-error'), '', '저장 성공 시 에러 없음');
  await unmount();
}

async function test15_safe_async_save_mid_edit_keeps_dirty() {
  printTestHeader('테스트 15: SafeDirtyFormSync - 저장 중 편집은 dirty 유지');
  let resolveSave;
  const pending = new Promise((resolve) => {
    resolveSave = resolve;
  });
  const saved = [];
  const { container, unmount } = await mount(
    createElement(SafeDirtyFormSync, {
      recordId: 'r1',
      initialValues: createInitialValues(),
      onSave: async (snapshot) => {
        saved.push(cloneFormSnapshot(snapshot));
        await pending;
      },
    })
  );
  await setInputValue(container.querySelector('[data-testid="title-input"]'), 'First');
  await click(container.querySelector('[data-testid="save-button"]'));
  checkEqual(text(container, 'is-saving'), 'true', '저장 중');
  await setInputValue(container.querySelector('[data-testid="title-input"]'), 'Second');
  checkEqual(text(container, 'draft-title'), 'Second', '저장 중 추가 편집');
  await act(async () => {
    resolveSave();
    await pending;
  });
  await act(async () => {});
  checkEqual(saved[0].title, 'First', 'baseline은 submitted First');
  checkEqual(text(container, 'draft-title'), 'Second', 'draft는 Second 유지');
  checkEqual(text(container, 'is-dirty'), 'true', 'mid-save delta로 dirty 유지');
  checkEqual(text(container, 'is-saving'), 'false', '저장 완료 후 isSaving false');
  await unmount();
}

async function test16_safe_async_save_reject_and_duplicate_guard() {
  printTestHeader('테스트 16: SafeDirtyFormSync - 저장 거부 + 중복 저장 가드');
  let resolveSave;
  let callCount = 0;
  const pending = new Promise((resolve) => {
    resolveSave = resolve;
  });
  const { container, unmount } = await mount(
    createElement(SafeDirtyFormSync, {
      recordId: 'r1',
      initialValues: createInitialValues(),
      onSave: async () => {
        callCount += 1;
        await pending;
        throw new Error('save failed');
      },
    })
  );
  await setInputValue(container.querySelector('[data-testid="title-input"]'), 'Boom');
  await click(container.querySelector('[data-testid="save-button"]'));
  checkEqual(text(container, 'is-saving'), 'true', '첫 저장 시작');
  await click(container.querySelector('[data-testid="save-button"]'));
  checkEqual(callCount, 1, 'isSaving 중 중복 저장 무시');
  await act(async () => {
    resolveSave();
    await pending.catch(() => {});
  });
  await act(async () => {});
  checkEqual(text(container, 'is-saving'), 'false', '거부 후 isSaving false');
  checkEqual(text(container, 'save-error'), 'save failed', 'saveError 노출');
  checkEqual(text(container, 'is-dirty'), 'true', '거부 후에도 dirty 유지');
  checkEqual(text(container, 'draft-title'), 'Boom', '거부 시 draft 유지');
  await unmount();
}

async function test17_safe_beforeunload_and_cleanup() {
  printTestHeader('테스트 17: SafeDirtyFormSync - beforeunload 가드/정리');
  const { container, unmount } = await mount(
    createElement(SafeDirtyFormSync, {
      recordId: 'r1',
      initialValues: createInitialValues(),
      onSave: async () => {},
    })
  );
  let cleanEvent = fireBeforeUnload();
  checkEqual(cleanEvent.event.defaultPrevented, false, 'clean 상태에서는 beforeunload 미차단');
  await setInputValue(container.querySelector('[data-testid="title-input"]'), 'Dirty');
  checkEqual(text(container, 'is-dirty'), 'true', 'dirty 상태');
  let dirtyEvent = fireBeforeUnload();
  checkEqual(dirtyEvent.event.defaultPrevented, true, 'dirty 상태에서 beforeunload preventDefault');
  await setInputValue(container.querySelector('[data-testid="title-input"]'), 'Draft');
  checkEqual(text(container, 'is-dirty'), 'false', '되돌리면 clean');
  let restoredEvent = fireBeforeUnload();
  checkEqual(restoredEvent.event.defaultPrevented, false, 'clean 복귀 후 리스너 비활성');
  await setInputValue(container.querySelector('[data-testid="title-input"]'), 'Again');
  checkEqual(text(container, 'is-dirty'), 'true', '다시 dirty');
  await unmount();
  let afterUnmount = fireBeforeUnload();
  checkEqual(afterUnmount.event.defaultPrevented, false, '언마운트 후 beforeunload 리스너 제거');
  void countBeforeUnloadListeners;
}

async function test18_safe_strictmode_and_server_version() {
  printTestHeader('테스트 18: SafeDirtyFormSync - StrictMode + serverVersion 재초기화');
  const { container, root, unmount } = await mount(
    createElement(
      StrictMode,
      null,
      createElement(SafeDirtyFormSync, {
        recordId: 'r1',
        serverVersion: 1,
        initialValues: createInitialValues({ title: 'V1' }),
        onSave: async () => {},
      })
    )
  );
  checkEqual(text(container, 'is-dirty'), 'false', 'StrictMode 초기 clean');
  await setInputValue(container.querySelector('[data-testid="title-input"]'), 'Edited');
  checkEqual(text(container, 'is-dirty'), 'true', 'StrictMode에서도 dirty');
  await act(async () => {
    root.render(
      createElement(
        StrictMode,
        null,
        createElement(SafeDirtyFormSync, {
          recordId: 'r1',
          serverVersion: 2,
          initialValues: createInitialValues({ title: 'V2' }),
          onSave: async () => {},
        })
      )
    );
  });
  checkEqual(text(container, 'draft-title'), 'V2', 'serverVersion 변경 시 draft 재초기화');
  checkEqual(text(container, 'is-dirty'), 'false', 'serverVersion 변경 후 clean');
  checkEqual(attr(container, 'data-server-version'), '2', 'serverVersion 속성 갱신');
  const unexpected = unexpectedConsoleErrors.filter((text) => !text.includes('ReactDOMTestUtils'));
  checkEqual(unexpected.length, 0, 'StrictMode에서 예상치 못한 console.error 없음');
  await unmount();
}

async function runAll() {
  const tests = [
    test01_clone_normalize_equal_helpers,
    test02_boolean_flag_stays_dirty_after_revert,
    test03_mutable_ref_corrupts_baseline,
    test04_prop_overwrite_wipes_draft_on_inline_rerender,
    test05_naive_json_key_order_and_undefined,
    test06_naive_json_loses_mid_save_edits,
    test07_safe_initial_clean_and_edit_dirty,
    test08_safe_revert_scalar_nested_and_tags,
    test09_safe_immutable_isolation_from_external_mutation,
    test10_safe_key_order_and_undefined_equivalence,
    test11_safe_preserves_draft_on_inline_initial_values_rerender,
    test12_safe_record_id_switch_resets,
    test13_safe_explicit_reset,
    test14_safe_async_save_success_clean,
    test15_safe_async_save_mid_edit_keeps_dirty,
    test16_safe_async_save_reject_and_duplicate_guard,
    test17_safe_beforeunload_and_cleanup,
    test18_safe_strictmode_and_server_version,
  ];
  for (const test of tests) {
    await test();
  }
  const unexpected = unexpectedConsoleErrors.filter((text) => !text.includes('ReactDOMTestUtils'));
  console.log(`\n${'='.repeat(60)}`);
  console.log(`결과: PASS ${passCount} FAIL ${failCount}`);
  console.log(`검증(assertion): ${assertionCount}개`);
  console.log(`테스트 함수: ${tests.length}개`);
  console.log(`예상치 못한 console.error: ${unexpected.length}`);
  console.log('='.repeat(60));
  if (failCount > 0 || unexpected.length > 0) {
    process.exitCode = 1;
  }
}

runAll().catch((error) => {
  console.error(error);
  process.exit(1);
});
