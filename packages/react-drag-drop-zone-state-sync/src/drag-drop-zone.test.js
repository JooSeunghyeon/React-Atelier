process.env.NODE_ENV = 'development';

import { JSDOM } from 'jsdom';
import { act, createElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BooleanDragZone,
  NoPreventDefaultDropZone,
  CounterNoDropResetZone,
  UnvalidatedDropZone,
  SafeDropZone,
  hasFiles,
  matchesAccept,
  validateDroppedFiles,
} from './drag-drop-zone.js';

const dom = new JSDOM('<!DOCTYPE html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/',
  pretendToBeVisual: true,
});

globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.File = dom.window.File;
globalThis.Blob = dom.window.Blob;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(globalThis, 'navigator', {
  value: dom.window.navigator,
  writable: true,
  configurable: true,
});

let testResults = [];
let failedTests = 0;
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

function assert(condition, message) {
  if (!condition) {
    console.error(`FAIL: ${message}`);
    testResults.push(`FAIL: ${message}`);
    failedTests++;
  } else {
    console.log(`PASS: ${message}`);
    testResults.push(`PASS: ${message}`);
  }
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    console.error(`FAIL: ${message}`);
    console.error(`   Expected: ${expected}`);
    console.error(`   Actual: ${actual}`);
    testResults.push(`FAIL: ${message} (expected: ${expected}, actual: ${actual})`);
    failedTests++;
  } else {
    console.log(`PASS: ${message}`);
    testResults.push(`PASS: ${message}`);
  }
}

function assertDeepEqual(actual, expected, message) {
  const actualStr = JSON.stringify(actual);
  const expectedStr = JSON.stringify(expected);
  if (actualStr !== expectedStr) {
    console.error(`FAIL: ${message}`);
    console.error(`   Expected: ${expectedStr}`);
    console.error(`   Actual: ${actualStr}`);
    testResults.push(`FAIL: ${message}`);
    failedTests++;
  } else {
    console.log(`PASS: ${message}`);
    testResults.push(`PASS: ${message}`);
  }
}

function printTestHeader(title) {
  console.log(`\n${'='.repeat(60)}`);
  console.log(title);
  console.log('='.repeat(60));
}

function createMockFile(name, options = {}) {
  const { type = '', size = 4, content = 'test' } = options;
  const file = new File([content], name, { type });
  if (typeof size === 'number' && file.size !== size) {
    Object.defineProperty(file, 'size', { value: size });
  }
  return file;
}

function createFileList(files) {
  const list = {
    length: files.length,
    item(index) {
      return files[index] ?? null;
    },
    *[Symbol.iterator]() {
      for (const file of files) {
        yield file;
      }
    },
  };
  files.forEach((file, index) => {
    list[index] = file;
  });
  return list;
}

function createMockDataTransfer({ types = [], files = [], dropEffect = 'none' } = {}) {
  const transfer = {
    types: Object.freeze([...types]),
    files: createFileList(files),
    items: files.map((file) => ({ kind: 'file', type: file.type, getAsFile: () => file })),
    dropEffect,
    effectAllowed: 'all',
    setData() {},
    getData() {
      return '';
    },
    clearData() {},
    setDragImage() {},
  };
  return transfer;
}

function fireDragEvent(element, type, dataTransfer, init = {}) {
  const event = new dom.window.Event(type, {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  Object.defineProperty(event, 'dataTransfer', {
    configurable: true,
    value: dataTransfer,
  });
  element.dispatchEvent(event);
  return event;
}

function attr(container, name) {
  const zone = container.querySelector('[data-testid="drop-zone"]');
  return zone ? zone.getAttribute(name) : null;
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

async function test01_boolean_child_flicker() {
  printTestHeader('테스트 1: BooleanDragZone - 자식 진입 시 isDragging 깜빡임');
  const { container, unmount } = await mount(createElement(BooleanDragZone));
  const zone = container.querySelector('[data-testid="drop-zone"]');
  const child = container.querySelector('[data-testid="child-span"]');
  const fileTransfer = createMockDataTransfer({ types: ['Files'], files: [createMockFile('a.png', { type: 'image/png' })] });
  await act(async () => {
    fireDragEvent(zone, 'dragenter', fileTransfer);
  });
  assertEqual(attr(container, 'data-dragging'), 'true', 'zone dragenter 후 isDragging true');
  await act(async () => {
    fireDragEvent(child, 'dragenter', fileTransfer);
    fireDragEvent(zone, 'dragleave', fileTransfer);
  });
  assertEqual(attr(container, 'data-dragging'), 'false', '자식 진입 후 parent dragleave로 isDragging false (깜빡임)');
  await unmount();
}

async function test02_no_prevent_default_dragover() {
  printTestHeader('테스트 2: NoPreventDefaultDropZone - dragover defaultPrevented false');
  const { container, unmount } = await mount(createElement(NoPreventDefaultDropZone));
  const zone = container.querySelector('[data-testid="drop-zone"]');
  const fileTransfer = createMockDataTransfer({ types: ['Files'], files: [createMockFile('a.png', { type: 'image/png' })] });
  let overEvent;
  await act(async () => {
    overEvent = fireDragEvent(zone, 'dragover', fileTransfer);
  });
  assertEqual(overEvent.defaultPrevented, false, 'onDragOver에서 preventDefault 미호출 → defaultPrevented false');
  assertEqual(attr(container, 'data-over-prevented'), 'false', '컴포넌트가 관측한 over prevented=false');
  await unmount();
}

async function test03_counter_drop_while_nested_stuck() {
  printTestHeader('테스트 3: CounterNoDropResetZone - 중첩 drop 후 isDragging 고착');
  const { container, unmount } = await mount(createElement(CounterNoDropResetZone));
  const zone = container.querySelector('[data-testid="drop-zone"]');
  const child = container.querySelector('[data-testid="child-span"]');
  const file = createMockFile('a.png', { type: 'image/png' });
  const fileTransfer = createMockDataTransfer({ types: ['Files'], files: [file] });
  await act(async () => {
    fireDragEvent(zone, 'dragenter', fileTransfer);
  });
  assertEqual(attr(container, 'data-depth'), '1', 'zone enter 후 depth=1');
  assertEqual(attr(container, 'data-dragging'), 'true', 'depth=1에서 isDragging true');
  await act(async () => {
    fireDragEvent(child, 'dragenter', fileTransfer);
  });
  assertEqual(attr(container, 'data-depth'), '2', '자식 enter 후 depth=2');
  await act(async () => {
    fireDragEvent(child, 'drop', fileTransfer);
  });
  assertEqual(attr(container, 'data-depth'), '2', 'drop 후에도 depth 리셋 안 됨 (2 유지)');
  assertEqual(attr(container, 'data-dragging'), 'true', '중첩 drop 후 isDragging이 true로 고착');
  assertEqual(attr(container, 'data-file-count'), '1', '파일은 수신됨');
  await unmount();
}

async function test04_counter_stray_negative_dragleave() {
  printTestHeader('테스트 4: CounterNoDropResetZone - 예상치 못한 dragleave로 depth -1');
  const { container, unmount } = await mount(createElement(CounterNoDropResetZone));
  const zone = container.querySelector('[data-testid="drop-zone"]');
  const fileTransfer = createMockDataTransfer({ types: ['Files'], files: [createMockFile('a.png', { type: 'image/png' })] });
  await act(async () => {
    fireDragEvent(zone, 'dragleave', fileTransfer);
  });
  assertEqual(attr(container, 'data-depth'), '-1', 'enter 없이 leave → depth=-1');
  await act(async () => {
    fireDragEvent(zone, 'dragenter', fileTransfer);
  });
  assertEqual(attr(container, 'data-depth'), '0', '다음 enter 후 depth=0');
  assertEqual(attr(container, 'data-dragging'), 'false', 'depth===1이 아니므로 isDragging 활성화 실패');
  await unmount();
}

async function test05_unvalidated_non_file_and_bad_files() {
  printTestHeader('테스트 5: UnvalidatedDropZone - 비파일 드래그 활성화 및 검증 없음');
  const { container, unmount } = await mount(createElement(UnvalidatedDropZone));
  const zone = container.querySelector('[data-testid="drop-zone"]');
  const textTransfer = createMockDataTransfer({ types: ['text/plain'], files: [] });
  await act(async () => {
    fireDragEvent(zone, 'dragenter', textTransfer);
  });
  assertEqual(attr(container, 'data-dragging'), 'true', 'text/plain 드래그에도 isDragging true');
  const good = createMockFile('ok.png', { type: 'image/png', size: 10 });
  await act(async () => {
    fireDragEvent(zone, 'drop', createMockDataTransfer({ types: ['Files'], files: [good] }));
  });
  assertEqual(attr(container, 'data-file-names'), 'ok.png', '정상 파일 수신');
  const bad = createMockFile('evil.exe', { type: 'application/octet-stream', size: 999999 });
  await act(async () => {
    fireDragEvent(zone, 'drop', createMockDataTransfer({ types: ['Files'], files: [bad] }));
  });
  assertEqual(attr(container, 'data-file-names'), 'evil.exe', '검증 없이 잘못된 파일로 기존 상태 덮어씀');
  await unmount();
}

async function test06_safe_has_files_and_helpers() {
  printTestHeader('테스트 6: hasFiles / matchesAccept / validateDroppedFiles 헬퍼');
  assertEqual(hasFiles(createMockDataTransfer({ types: ['Files'] })), true, "types에 'Files' 있으면 true");
  assertEqual(hasFiles(createMockDataTransfer({ types: ['text/plain'] })), false, 'text/plain만 있으면 false');
  assertEqual(hasFiles(null), false, 'null dataTransfer는 false');
  assertEqual(matchesAccept(createMockFile('a.png', { type: 'image/png' }), ['.png']), true, '.png 확장자 매칭');
  assertEqual(matchesAccept(createMockFile('a.jpg', { type: 'image/jpeg' }), ['image/*']), true, 'image/* MIME 와일드카드');
  assertEqual(matchesAccept(createMockFile('a.txt', { type: 'text/plain' }), ['image/png', '.png']), false, '불일치 거부');
  const oversized = createMockFile('big.png', { type: 'image/png', size: 1000 });
  const sizeResult = validateDroppedFiles([oversized], { accept: ['.png'], maxSizeBytes: 100 });
  assertEqual(sizeResult.accepted.length, 0, '크기 초과 시 accepted 비움');
  assertEqual(sizeResult.rejections[0].reason, 'size', '크기 초과 reason=size');
  const countResult = validateDroppedFiles(
    [createMockFile('a.png', { type: 'image/png' }), createMockFile('b.png', { type: 'image/png' })],
    { maxFiles: 1 }
  );
  assertEqual(countResult.rejections[0].reason, 'count', '개수 초과 reason=count');
  const emptyResult = validateDroppedFiles([], {});
  assertEqual(emptyResult.rejections[0].reason, 'empty', '빈 드롭 reason=empty');
}

async function test07_safe_ignores_non_file_drag() {
  printTestHeader('테스트 7: SafeDropZone - 비파일 text 드래그 무시');
  const { container, unmount } = await mount(
    createElement(SafeDropZone, { accept: ['.png'], maxSizeBytes: 1000, maxFiles: 3 })
  );
  const zone = container.querySelector('[data-testid="drop-zone"]');
  const textTransfer = createMockDataTransfer({ types: ['text/plain'], files: [] });
  await act(async () => {
    fireDragEvent(zone, 'dragenter', textTransfer);
  });
  assertEqual(attr(container, 'data-dragging'), 'false', 'Files가 없으면 isDragging 유지 false');
  assertEqual(attr(container, 'data-depth'), '0', '비파일 enter는 depth를 올리지 않음');
  await unmount();
}

async function test08_safe_nested_enter_leave_and_prevent_default() {
  printTestHeader('테스트 8: SafeDropZone - 중첩 enter/leave + dragover preventDefault/copy');
  const { container, unmount } = await mount(createElement(SafeDropZone, { accept: ['image/*'] }));
  const zone = container.querySelector('[data-testid="drop-zone"]');
  const child = container.querySelector('[data-testid="child-span"]');
  const fileTransfer = createMockDataTransfer({
    types: ['Files'],
    files: [createMockFile('a.png', { type: 'image/png' })],
  });
  await act(async () => {
    fireDragEvent(zone, 'dragenter', fileTransfer);
    fireDragEvent(child, 'dragenter', fileTransfer);
  });
  assertEqual(attr(container, 'data-depth'), '2', '중첩 enter 후 depth=2');
  assertEqual(attr(container, 'data-dragging'), 'true', '중첩 중 isDragging true');
  await act(async () => {
    fireDragEvent(zone, 'dragleave', fileTransfer);
  });
  assertEqual(attr(container, 'data-depth'), '1', 'parent leave 후 depth=1');
  assertEqual(attr(container, 'data-dragging'), 'true', '아직 자식 안이므로 isDragging true 유지');
  await act(async () => {
    fireDragEvent(child, 'dragleave', fileTransfer);
  });
  assertEqual(attr(container, 'data-depth'), '0', '완전 leave 후 depth=0');
  assertEqual(attr(container, 'data-dragging'), 'false', '완전 leave 후 isDragging false');
  let overEvent;
  await act(async () => {
    overEvent = fireDragEvent(zone, 'dragover', fileTransfer);
  });
  assertEqual(overEvent.defaultPrevented, true, '파일 dragover에서 preventDefault 호출');
  assertEqual(fileTransfer.dropEffect, 'copy', "dropEffect='copy'");
  assertEqual(attr(container, 'data-drop-effect'), 'copy', '관측 dropEffect=copy');
  const textTransfer = createMockDataTransfer({ types: ['text/plain'], files: [], dropEffect: 'none' });
  await act(async () => {
    fireDragEvent(zone, 'dragover', textTransfer);
  });
  assertEqual(textTransfer.dropEffect, 'none', '비파일 dragover dropEffect=none');
  await unmount();
}

async function test09_safe_drop_resets_depth_while_nested() {
  printTestHeader('테스트 9: SafeDropZone - 중첩 중 drop 시 depth/isDragging 즉시 리셋');
  const { container, unmount } = await mount(createElement(SafeDropZone, { accept: ['.png'], maxFiles: 5 }));
  const zone = container.querySelector('[data-testid="drop-zone"]');
  const child = container.querySelector('[data-testid="child-span"]');
  const file = createMockFile('ok.png', { type: 'image/png', size: 8 });
  const fileTransfer = createMockDataTransfer({ types: ['Files'], files: [file] });
  await act(async () => {
    fireDragEvent(zone, 'dragenter', fileTransfer);
    fireDragEvent(child, 'dragenter', fileTransfer);
  });
  assertEqual(attr(container, 'data-depth'), '2', 'drop 전 depth=2');
  await act(async () => {
    fireDragEvent(child, 'drop', fileTransfer);
  });
  assertEqual(attr(container, 'data-depth'), '0', 'drop 후 depth=0');
  assertEqual(attr(container, 'data-dragging'), 'false', 'drop 후 isDragging false');
  assertEqual(attr(container, 'data-file-names'), 'ok.png', '유효 파일 수용');
  await unmount();
}

async function test10_safe_stray_dragleave_clamped() {
  printTestHeader('테스트 10: SafeDropZone - stray dragleave depth 클램프');
  const { container, unmount } = await mount(createElement(SafeDropZone));
  const zone = container.querySelector('[data-testid="drop-zone"]');
  const fileTransfer = createMockDataTransfer({ types: ['Files'], files: [createMockFile('a.png', { type: 'image/png' })] });
  await act(async () => {
    fireDragEvent(zone, 'dragleave', fileTransfer);
  });
  assertEqual(attr(container, 'data-depth'), '0', 'enter 없이 leave해도 depth는 0 (음수 방지)');
  await act(async () => {
    fireDragEvent(zone, 'dragenter', fileTransfer);
  });
  assertEqual(attr(container, 'data-depth'), '1', '다음 enter로 depth=1');
  assertEqual(attr(container, 'data-dragging'), 'true', '클램프 덕분에 정상 활성화');
  await unmount();
}

async function test11_safe_dragend_and_blur_cleanup() {
  printTestHeader('테스트 11: SafeDropZone - dragend / window blur 리셋');
  const { container, unmount } = await mount(createElement(SafeDropZone));
  const zone = container.querySelector('[data-testid="drop-zone"]');
  const fileTransfer = createMockDataTransfer({ types: ['Files'], files: [createMockFile('a.png', { type: 'image/png' })] });
  await act(async () => {
    fireDragEvent(zone, 'dragenter', fileTransfer);
  });
  assertEqual(attr(container, 'data-dragging'), 'true', 'enter 후 dragging true');
  await act(async () => {
    window.dispatchEvent(new dom.window.Event('dragend'));
  });
  assertEqual(attr(container, 'data-dragging'), 'false', 'window dragend 후 isDragging false');
  assertEqual(attr(container, 'data-depth'), '0', 'window dragend 후 depth=0');
  await act(async () => {
    fireDragEvent(zone, 'dragenter', fileTransfer);
  });
  assertEqual(attr(container, 'data-dragging'), 'true', '재enter 후 dragging true');
  await act(async () => {
    window.dispatchEvent(new dom.window.Event('blur'));
  });
  assertEqual(attr(container, 'data-dragging'), 'false', 'window blur 후 isDragging false');
  assertEqual(attr(container, 'data-depth'), '0', 'window blur 후 depth=0');
  await unmount();
}

async function test12_safe_unmount_removes_listeners() {
  printTestHeader('테스트 12: SafeDropZone - 언마운트 시 blur/dragend 리스너 제거');
  const addSpy = [];
  const removeSpy = [];
  const originalAdd = window.addEventListener.bind(window);
  const originalRemove = window.removeEventListener.bind(window);
  window.addEventListener = (type, listener, options) => {
    addSpy.push(type);
    return originalAdd(type, listener, options);
  };
  window.removeEventListener = (type, listener, options) => {
    removeSpy.push(type);
    return originalRemove(type, listener, options);
  };
  const { unmount } = await mount(createElement(SafeDropZone));
  assert(addSpy.includes('blur'), '마운트 시 blur 리스너 등록');
  assert(addSpy.includes('dragend'), '마운트 시 dragend 리스너 등록');
  await unmount();
  assert(removeSpy.includes('blur'), '언마운트 시 blur 리스너 제거');
  assert(removeSpy.includes('dragend'), '언마운트 시 dragend 리스너 제거');
  window.addEventListener = originalAdd;
  window.removeEventListener = originalRemove;
}

async function test13_safe_strictmode_double_mount() {
  printTestHeader('테스트 13: SafeDropZone - StrictMode 이중 마운트 후 리스너 1세트');
  const addSpy = [];
  const removeSpy = [];
  const originalAdd = window.addEventListener.bind(window);
  const originalRemove = window.removeEventListener.bind(window);
  window.addEventListener = (type, listener, options) => {
    addSpy.push(type);
    return originalAdd(type, listener, options);
  };
  window.removeEventListener = (type, listener, options) => {
    removeSpy.push(type);
    return originalRemove(type, listener, options);
  };
  const { container, unmount } = await mount(
    createElement(StrictMode, null, createElement(SafeDropZone))
  );
  const blurAdds = addSpy.filter((type) => type === 'blur').length;
  const blurRemoves = removeSpy.filter((type) => type === 'blur').length;
  assert(blurAdds >= 2, `StrictMode에서 blur add >= 2 (실제 ${blurAdds})`);
  assert(blurRemoves >= 1, `StrictMode cleanup으로 blur remove >= 1 (실제 ${blurRemoves})`);
  assertEqual(blurAdds - blurRemoves, 1, '최종 blur 리스너 순증분 1');
  const zone = container.querySelector('[data-testid="drop-zone"]');
  const fileTransfer = createMockDataTransfer({ types: ['Files'], files: [createMockFile('a.png', { type: 'image/png' })] });
  await act(async () => {
    fireDragEvent(zone, 'dragenter', fileTransfer);
    window.dispatchEvent(new dom.window.Event('blur'));
  });
  assertEqual(attr(container, 'data-dragging'), 'false', 'StrictMode 후에도 blur 리셋 동작');
  await unmount();
  window.addEventListener = originalAdd;
  window.removeEventListener = originalRemove;
}

async function test14_safe_validation_preserves_prior_files() {
  printTestHeader('테스트 14: SafeDropZone - MIME/확장자/크기/개수 검증 및 기존 파일 유지');
  const { container, unmount } = await mount(
    createElement(SafeDropZone, {
      accept: ['.png', 'image/jpeg'],
      maxSizeBytes: 100,
      maxFiles: 2,
    })
  );
  const zone = container.querySelector('[data-testid="drop-zone"]');
  const ok = createMockFile('ok.png', { type: 'image/png', size: 40 });
  await act(async () => {
    fireDragEvent(zone, 'drop', createMockDataTransfer({ types: ['Files'], files: [ok] }));
  });
  assertEqual(attr(container, 'data-file-names'), 'ok.png', '초기 유효 파일 수용');
  assertEqual(attr(container, 'data-rejection-count'), '0', '초기 거부 없음');
  const badType = createMockFile('nope.gif', { type: 'image/gif', size: 10 });
  await act(async () => {
    fireDragEvent(zone, 'drop', createMockDataTransfer({ types: ['Files'], files: [badType] }));
  });
  assertEqual(attr(container, 'data-file-names'), 'ok.png', 'MIME/확장자 거부 시 기존 파일 유지');
  assertEqual(attr(container, 'data-rejection-reasons'), 'type', '거부 reason=type');
  const badSize = createMockFile('big.png', { type: 'image/png', size: 500 });
  await act(async () => {
    fireDragEvent(zone, 'drop', createMockDataTransfer({ types: ['Files'], files: [badSize] }));
  });
  assertEqual(attr(container, 'data-file-names'), 'ok.png', '크기 거부 시 기존 파일 유지');
  assertEqual(attr(container, 'data-rejection-reasons'), 'size', '거부 reason=size');
  const tooMany = [
    createMockFile('a.png', { type: 'image/png', size: 10 }),
    createMockFile('b.png', { type: 'image/png', size: 10 }),
    createMockFile('c.png', { type: 'image/png', size: 10 }),
  ];
  await act(async () => {
    fireDragEvent(zone, 'drop', createMockDataTransfer({ types: ['Files'], files: tooMany }));
  });
  assertEqual(attr(container, 'data-file-names'), 'ok.png', '개수 거부 시 기존 파일 유지');
  assertEqual(attr(container, 'data-rejection-reasons'), 'count', '거부 reason=count');
  const jpeg = createMockFile('photo.jpg', { type: 'image/jpeg', size: 50 });
  await act(async () => {
    fireDragEvent(zone, 'drop', createMockDataTransfer({ types: ['Files'], files: [jpeg] }));
  });
  assertEqual(attr(container, 'data-file-names'), 'photo.jpg', '유효 JPEG로 교체 수용');
  assertEqual(attr(container, 'data-rejection-count'), '0', '유효 드롭 후 거부 목록 비움');
  await unmount();
}

async function test15_safe_empty_drop() {
  printTestHeader('테스트 15: SafeDropZone - Files 타입이지만 빈 files');
  const { container, unmount } = await mount(
    createElement(SafeDropZone, { accept: ['.png'], maxFiles: 3 })
  );
  const zone = container.querySelector('[data-testid="drop-zone"]');
  const prior = createMockFile('keep.png', { type: 'image/png', size: 8 });
  await act(async () => {
    fireDragEvent(zone, 'drop', createMockDataTransfer({ types: ['Files'], files: [prior] }));
  });
  assertEqual(attr(container, 'data-file-names'), 'keep.png', '사전 파일 설정');
  await act(async () => {
    fireDragEvent(zone, 'drop', createMockDataTransfer({ types: ['Files'], files: [] }));
  });
  assertEqual(attr(container, 'data-file-names'), 'keep.png', '빈 드롭은 기존 파일 유지');
  assertEqual(attr(container, 'data-rejection-reasons'), 'empty', '빈 드롭 reason=empty');
  assertEqual(attr(container, 'data-dragging'), 'false', '빈 드롭 후에도 isDragging false');
  await unmount();
}

async function test16_safe_disabled_drop_effect_none() {
  printTestHeader('테스트 16: SafeDropZone - disabled 시 dropEffect none');
  const { container, unmount } = await mount(createElement(SafeDropZone, { disabled: true }));
  const zone = container.querySelector('[data-testid="drop-zone"]');
  const fileTransfer = createMockDataTransfer({ types: ['Files'], files: [createMockFile('a.png', { type: 'image/png' })] });
  await act(async () => {
    fireDragEvent(zone, 'dragenter', fileTransfer);
    fireDragEvent(zone, 'dragover', fileTransfer);
  });
  assertEqual(attr(container, 'data-dragging'), 'false', 'disabled면 enter해도 dragging false');
  assertEqual(fileTransfer.dropEffect, 'none', "disabled dragover dropEffect='none'");
  await unmount();
}

async function test17_compare_boolean_vs_safe_child_path() {
  printTestHeader('테스트 17: 비교 - 같은 자식 경로에서 Boolean vs Safe');
  const fileTransfer = createMockDataTransfer({
    types: ['Files'],
    files: [createMockFile('a.png', { type: 'image/png' })],
  });
  const booleanMount = await mount(createElement(BooleanDragZone));
  const booleanZone = booleanMount.container.querySelector('[data-testid="drop-zone"]');
  const booleanChild = booleanMount.container.querySelector('[data-testid="child-span"]');
  await act(async () => {
    fireDragEvent(booleanZone, 'dragenter', fileTransfer);
    fireDragEvent(booleanChild, 'dragenter', fileTransfer);
    fireDragEvent(booleanZone, 'dragleave', fileTransfer);
  });
  assertEqual(attr(booleanMount.container, 'data-dragging'), 'false', 'Boolean: 자식 경로에서 false');
  await booleanMount.unmount();
  const safeMount = await mount(createElement(SafeDropZone));
  const safeZone = safeMount.container.querySelector('[data-testid="drop-zone"]');
  const safeChild = safeMount.container.querySelector('[data-testid="child-span"]');
  await act(async () => {
    fireDragEvent(safeZone, 'dragenter', fileTransfer);
    fireDragEvent(safeChild, 'dragenter', fileTransfer);
    fireDragEvent(safeZone, 'dragleave', fileTransfer);
  });
  assertEqual(attr(safeMount.container, 'data-dragging'), 'true', 'Safe: 같은 경로에서 true 유지');
  await safeMount.unmount();
}

async function runAll() {
  const tests = [
    test01_boolean_child_flicker,
    test02_no_prevent_default_dragover,
    test03_counter_drop_while_nested_stuck,
    test04_counter_stray_negative_dragleave,
    test05_unvalidated_non_file_and_bad_files,
    test06_safe_has_files_and_helpers,
    test07_safe_ignores_non_file_drag,
    test08_safe_nested_enter_leave_and_prevent_default,
    test09_safe_drop_resets_depth_while_nested,
    test10_safe_stray_dragleave_clamped,
    test11_safe_dragend_and_blur_cleanup,
    test12_safe_unmount_removes_listeners,
    test13_safe_strictmode_double_mount,
    test14_safe_validation_preserves_prior_files,
    test15_safe_empty_drop,
    test16_safe_disabled_drop_effect_none,
    test17_compare_boolean_vs_safe_child_path,
  ];
  for (const test of tests) {
    await test();
  }
  const unexpected = unexpectedConsoleErrors.filter((text) => !text.includes('ReactDOMTestUtils'));
  console.log(`\n${'='.repeat(60)}`);
  console.log(`결과: PASS ${testResults.filter((line) => line.startsWith('PASS')).length} FAIL ${failedTests}`);
  console.log(`예상치 못한 console.error: ${unexpected.length}`);
  console.log(`테스트 함수: ${tests.length}개`);
  console.log('='.repeat(60));
  if (failedTests > 0 || unexpected.length > 0) {
    process.exitCode = 1;
  }
}

runAll().catch((error) => {
  console.error(error);
  process.exit(1);
});
