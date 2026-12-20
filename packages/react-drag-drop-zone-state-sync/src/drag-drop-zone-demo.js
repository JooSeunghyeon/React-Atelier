process.env.NODE_ENV = 'development';

import { JSDOM } from 'jsdom';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BooleanDragZone,
  NoPreventDefaultDropZone,
  CounterNoDropResetZone,
  UnvalidatedDropZone,
  SafeDropZone,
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
  return {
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
}

function fireDragEvent(element, type, dataTransfer) {
  const event = new dom.window.Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', {
    configurable: true,
    value: dataTransfer,
  });
  element.dispatchEvent(event);
  return event;
}

function attr(container, name) {
  return container.querySelector('[data-testid="drop-zone"]').getAttribute(name);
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

async function demo() {
  console.log('=== React HTML5 Drag & Drop 드롭존 상태 동기화·파일 검증 설계 비교 ===');
  console.log('');

  const fileTransfer = createMockDataTransfer({
    types: ['Files'],
    files: [createMockFile('a.png', { type: 'image/png', size: 10 })],
  });
  const textTransfer = createMockDataTransfer({ types: ['text/plain'], files: [] });

  console.log('## 시나리오: 자식 요소로 포인터 이동 (enter child → leave parent)');
  {
    const booleanMount = await mount(createElement(BooleanDragZone));
    const zone = booleanMount.container.querySelector('[data-testid="drop-zone"]');
    const child = booleanMount.container.querySelector('[data-testid="child-span"]');
    await act(async () => {
      fireDragEvent(zone, 'dragenter', fileTransfer);
      fireDragEvent(child, 'dragenter', fileTransfer);
      fireDragEvent(zone, 'dragleave', fileTransfer);
    });
    console.log(`| BooleanDragZone | dragging=${attr(booleanMount.container, 'data-dragging')} |`);
    await booleanMount.unmount();

    const safeMount = await mount(createElement(SafeDropZone));
    const safeZone = safeMount.container.querySelector('[data-testid="drop-zone"]');
    const safeChild = safeMount.container.querySelector('[data-testid="child-span"]');
    await act(async () => {
      fireDragEvent(safeZone, 'dragenter', fileTransfer);
      fireDragEvent(safeChild, 'dragenter', fileTransfer);
      fireDragEvent(safeZone, 'dragleave', fileTransfer);
    });
    console.log(`| SafeDropZone | dragging=${attr(safeMount.container, 'data-dragging')} depth=${attr(safeMount.container, 'data-depth')} |`);
    await safeMount.unmount();
  }
  console.log('');

  console.log('## 시나리오: dragover preventDefault');
  {
    const noPrevent = await mount(createElement(NoPreventDefaultDropZone));
    const zone = noPrevent.container.querySelector('[data-testid="drop-zone"]');
    let overEvent;
    await act(async () => {
      overEvent = fireDragEvent(zone, 'dragover', fileTransfer);
    });
    console.log(`| NoPreventDefaultDropZone | defaultPrevented=${overEvent.defaultPrevented} |`);
    await noPrevent.unmount();

    const safe = await mount(createElement(SafeDropZone));
    const safeZone = safe.container.querySelector('[data-testid="drop-zone"]');
    const transfer = createMockDataTransfer({
      types: ['Files'],
      files: [createMockFile('a.png', { type: 'image/png' })],
    });
    let safeOver;
    await act(async () => {
      safeOver = fireDragEvent(safeZone, 'dragover', transfer);
    });
    console.log(`| SafeDropZone | defaultPrevented=${safeOver.defaultPrevented} dropEffect=${transfer.dropEffect} |`);
    await safe.unmount();
  }
  console.log('');

  console.log('## 시나리오: 중첩(depth=2)에서 drop');
  {
    const counter = await mount(createElement(CounterNoDropResetZone));
    const zone = counter.container.querySelector('[data-testid="drop-zone"]');
    const child = counter.container.querySelector('[data-testid="child-span"]');
    await act(async () => {
      fireDragEvent(zone, 'dragenter', fileTransfer);
      fireDragEvent(child, 'dragenter', fileTransfer);
      fireDragEvent(child, 'drop', fileTransfer);
    });
    console.log(`| CounterNoDropResetZone | depth=${attr(counter.container, 'data-depth')} dragging=${attr(counter.container, 'data-dragging')} |`);
    await counter.unmount();

    const safe = await mount(createElement(SafeDropZone, { accept: ['.png'] }));
    const safeZone = safe.container.querySelector('[data-testid="drop-zone"]');
    const safeChild = safe.container.querySelector('[data-testid="child-span"]');
    await act(async () => {
      fireDragEvent(safeZone, 'dragenter', fileTransfer);
      fireDragEvent(safeChild, 'dragenter', fileTransfer);
      fireDragEvent(safeChild, 'drop', fileTransfer);
    });
    console.log(`| SafeDropZone | depth=${attr(safe.container, 'data-depth')} dragging=${attr(safe.container, 'data-dragging')} files=${attr(safe.container, 'data-file-names')} |`);
    await safe.unmount();
  }
  console.log('');

  console.log('## 시나리오: stray dragleave 후 dragenter');
  {
    const counter = await mount(createElement(CounterNoDropResetZone));
    const zone = counter.container.querySelector('[data-testid="drop-zone"]');
    await act(async () => {
      fireDragEvent(zone, 'dragleave', fileTransfer);
      fireDragEvent(zone, 'dragenter', fileTransfer);
    });
    console.log(`| CounterNoDropResetZone | depth=${attr(counter.container, 'data-depth')} dragging=${attr(counter.container, 'data-dragging')} |`);
    await counter.unmount();

    const safe = await mount(createElement(SafeDropZone));
    const safeZone = safe.container.querySelector('[data-testid="drop-zone"]');
    await act(async () => {
      fireDragEvent(safeZone, 'dragleave', fileTransfer);
      fireDragEvent(safeZone, 'dragenter', fileTransfer);
    });
    console.log(`| SafeDropZone | depth=${attr(safe.container, 'data-depth')} dragging=${attr(safe.container, 'data-dragging')} |`);
    await safe.unmount();
  }
  console.log('');

  console.log('## 시나리오: text/plain 드래그 + 잘못된 파일로 기존 상태 덮어쓰기');
  {
    const unvalidated = await mount(createElement(UnvalidatedDropZone));
    const zone = unvalidated.container.querySelector('[data-testid="drop-zone"]');
    await act(async () => {
      fireDragEvent(zone, 'dragenter', textTransfer);
    });
    console.log(`| UnvalidatedDropZone | text drag dragging=${attr(unvalidated.container, 'data-dragging')} |`);
    await act(async () => {
      fireDragEvent(
        zone,
        'drop',
        createMockDataTransfer({
          types: ['Files'],
          files: [createMockFile('ok.png', { type: 'image/png', size: 10 })],
        })
      );
      fireDragEvent(
        zone,
        'drop',
        createMockDataTransfer({
          types: ['Files'],
          files: [createMockFile('evil.exe', { type: 'application/octet-stream', size: 9999 })],
        })
      );
    });
    console.log(`| UnvalidatedDropZone | after bad drop files=${attr(unvalidated.container, 'data-file-names')} |`);
    await unvalidated.unmount();

    const safe = await mount(
      createElement(SafeDropZone, { accept: ['.png'], maxSizeBytes: 100, maxFiles: 2 })
    );
    const safeZone = safe.container.querySelector('[data-testid="drop-zone"]');
    await act(async () => {
      fireDragEvent(safeZone, 'dragenter', textTransfer);
    });
    console.log(`| SafeDropZone | text drag dragging=${attr(safe.container, 'data-dragging')} |`);
    await act(async () => {
      fireDragEvent(
        safeZone,
        'drop',
        createMockDataTransfer({
          types: ['Files'],
          files: [createMockFile('ok.png', { type: 'image/png', size: 10 })],
        })
      );
      fireDragEvent(
        safeZone,
        'drop',
        createMockDataTransfer({
          types: ['Files'],
          files: [createMockFile('evil.exe', { type: 'application/octet-stream', size: 9999 })],
        })
      );
    });
    console.log(
      `| SafeDropZone | after bad drop files=${attr(safe.container, 'data-file-names')} rejections=${attr(safe.container, 'data-rejection-reasons')} |`
    );
    await safe.unmount();
  }
  console.log('');

  console.log('## 요약');
  console.log('| 설계 | 핵심 실패/성공 포인트 |');
  console.log('|------|----------------------|');
  console.log('| BooleanDragZone | 자식 진입 시 isDragging 깜빡임(false) |');
  console.log('| NoPreventDefaultDropZone | dragover defaultPrevented=false → 드롭 불가 |');
  console.log('| CounterNoDropResetZone | 중첩 drop 고착 / stray leave depth=-1 |');
  console.log('| UnvalidatedDropZone | 비파일 활성화·잘못된 파일로 상태 덮어씀 |');
  console.log('| SafeDropZone | Files 확인·depth 클램프·preventDefault·검증·리셋 |');
  console.log('');
  console.log('데모 완료');
}

demo().catch((error) => {
  console.error('데모 실행 중 오류:', error);
  process.exit(1);
});
