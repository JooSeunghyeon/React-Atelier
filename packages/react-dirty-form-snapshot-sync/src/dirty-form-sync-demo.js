process.env.NODE_ENV = 'development';

import { JSDOM } from 'jsdom';
import { act, createElement, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BooleanFlagDirtyForm,
  MutableSnapshotRefForm,
  PropOverwriteDirtyForm,
  NaiveJsonStringifyDirtyForm,
  SafeDirtyFormSync,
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
  return container.querySelector(`[data-testid="${testId}"]`).textContent;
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

async function click(button) {
  await act(async () => {
    const props = getReactProps(button);
    if (typeof props.onClick === 'function') {
      void props.onClick({
        preventDefault() {},
        stopPropagation() {},
      });
      return;
    }
    button.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  });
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

function SafeHost({ recordId, titleSeed, onSave }) {
  const [seed, setSeed] = useState(titleSeed);
  return createElement(
    'div',
    null,
    createElement(SafeDirtyFormSync, {
      recordId,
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

async function demo() {
  console.log('=== React 폼 dirty 스냅샷 동기화·비동기 저장 설계 비교 ===');
  console.log('');

  console.log('## 시나리오: 필드 되돌리기');
  {
    const booleanMount = await mount(
      createElement(BooleanFlagDirtyForm, { initialValues: createInitialValues() })
    );
    await setInputValue(booleanMount.container.querySelector('[data-testid="title-input"]'), 'Edited');
    await click(booleanMount.container.querySelector('[data-testid="revert-title"]'));
    console.log(`| BooleanFlagDirtyForm | dirty=${text(booleanMount.container, 'is-dirty')} (되돌린 뒤에도 true) |`);
    await booleanMount.unmount();

    const safeMount = await mount(
      createElement(SafeDirtyFormSync, {
        recordId: 'r1',
        initialValues: createInitialValues(),
        onSave: async () => {},
      })
    );
    await setInputValue(safeMount.container.querySelector('[data-testid="title-input"]'), 'Edited');
    await setInputValue(safeMount.container.querySelector('[data-testid="title-input"]'), 'Draft');
    console.log(`| SafeDirtyFormSync | dirty=${text(safeMount.container, 'is-dirty')} (되돌리면 false) |`);
    await safeMount.unmount();
  }
  console.log('');

  console.log('## 시나리오: nested 제자리 변경');
  {
    const initialValues = createInitialValues();
    const mutable = await mount(createElement(MutableSnapshotRefForm, { initialValues }));
    await click(mutable.container.querySelector('[data-testid="mutate-tags"]'));
    console.log(
      `| MutableSnapshotRefForm | dirty=${text(mutable.container, 'is-dirty')} originalTags=${initialValues.tags.join(',')} |`
    );
    await mutable.unmount();

    const safeValues = createInitialValues();
    const safe = await mount(
      createElement(SafeDirtyFormSync, {
        recordId: 'r1',
        initialValues: safeValues,
        onSave: async () => {},
      })
    );
    await click(safe.container.querySelector('[data-testid="add-tag"]'));
    console.log(
      `| SafeDirtyFormSync | dirty=${text(safe.container, 'is-dirty')} originalTags=${safeValues.tags.join(',')} |`
    );
    await safe.unmount();
  }
  console.log('');

  console.log('## 시나리오: 같은 recordId inline initialValues 재렌더');
  {
    const overwrite = await mount(
      createElement(PropOverwriteHost, { recordId: 'r1', titleSeed: 'Draft' })
    );
    await setInputValue(overwrite.container.querySelector('[data-testid="title-input"]'), 'Keep me');
    await click(overwrite.container.querySelector('[data-testid="bump-seed"]'));
    console.log(`| PropOverwriteDirtyForm | title=${text(overwrite.container, 'draft-title')} dirty=${text(overwrite.container, 'is-dirty')} |`);
    await overwrite.unmount();

    const safe = await mount(
      createElement(SafeHost, {
        recordId: 'r1',
        titleSeed: 'Draft',
        onSave: async () => {},
      })
    );
    await setInputValue(safe.container.querySelector('[data-testid="title-input"]'), 'Keep me');
    await click(safe.container.querySelector('[data-testid="bump-seed"]'));
    console.log(`| SafeDirtyFormSync | title=${text(safe.container, 'draft-title')} dirty=${text(safe.container, 'is-dirty')} |`);
    await safe.unmount();
  }
  console.log('');

  console.log('## 시나리오: JSON.stringify 키 순서 / 저장 중 편집');
  {
    const a = { title: 'A', bio: 'B' };
    const b = { bio: 'B', title: 'A' };
    console.log(
      `| Naive JSON.stringify | equal=${JSON.stringify(a) === JSON.stringify(b)} / normalize equal=${areFormSnapshotsEqual(a, b)} |`
    );

    let resolveSave;
    const pending = new Promise((resolve) => {
      resolveSave = resolve;
    });
    const naive = await mount(
      createElement(NaiveJsonStringifyDirtyForm, {
        initialValues: createInitialValues(),
        onSave: async () => pending,
      })
    );
    await setInputValue(naive.container.querySelector('[data-testid="title-input"]'), 'First');
    await click(naive.container.querySelector('[data-testid="save-button"]'));
    await setInputValue(naive.container.querySelector('[data-testid="title-input"]'), 'Second');
    await act(async () => {
      resolveSave();
      await pending;
    });
    await act(async () => {});
    console.log(`| NaiveJsonStringifyDirtyForm | mid-save 후 dirty=${text(naive.container, 'is-dirty')} title=${text(naive.container, 'draft-title')} |`);
    await naive.unmount();

    let resolveSafe;
    const safePending = new Promise((resolve) => {
      resolveSafe = resolve;
    });
    const safe = await mount(
      createElement(SafeDirtyFormSync, {
        recordId: 'r1',
        initialValues: createInitialValues(),
        onSave: async () => safePending,
      })
    );
    await setInputValue(safe.container.querySelector('[data-testid="title-input"]'), 'First');
    await click(safe.container.querySelector('[data-testid="save-button"]'));
    await setInputValue(safe.container.querySelector('[data-testid="title-input"]'), 'Second');
    await act(async () => {
      resolveSafe();
      await safePending;
    });
    await act(async () => {});
    console.log(`| SafeDirtyFormSync | mid-save 후 dirty=${text(safe.container, 'is-dirty')} title=${text(safe.container, 'draft-title')} |`);
    await safe.unmount();
  }
  console.log('');
  console.log('요약: boolean flag / mutable baseline / prop overwrite / naive JSON 저장은 실패하고,');
  console.log('SafeDirtyFormSync는 recordId 기준 재초기화·정규화 equal·submittedSnapshot baseline·beforeunload 가드로 막는다.');
}

demo().catch((error) => {
  console.error(error);
  process.exit(1);
});
