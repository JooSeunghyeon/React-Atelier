process.env.NODE_ENV = 'development';

import {
  createDom,
  setInputValue,
} from './test-helpers.js';
import { createElement, act, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  FailureAList,
  FailureBApp,
  FailureCOverwriteShared,
  FailureCPushOnChangeList,
  FailureCStrictModePush,
  FailureEPushEveryKeystroke,
  FailureEReplaceEveryKeystroke,
  parsePageWithNumber,
  parseTagsWithGet,
} from './failure-designs.js';
import { readPage, readTags } from './parse-helpers.js';
import {
  createListSearchStore,
  DesignSList,
  DesignSApp,
} from './success-components.js';

function mount(element) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(element);
  });
  return {
    container,
    unmount() {
      act(() => {
        root.unmount();
      });
      if (container.parentNode) {
        container.parentNode.removeChild(container);
      }
    },
  };
}

async function waitForPopstate() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

function text(container, testId) {
  return container.querySelector(`[data-testid="${testId}"]`).textContent;
}

console.log('=== React URL 검색 상태·히스토리 동기화 실패 지점·설계 비교 ===');
console.log('');

console.log('## 시나리오: 공유 URL로 마운트');
{
  createDom('http://localhost/list?q=hello&page=2&tag=a&tag=b');
  const a = mount(createElement(FailureAList));
  console.log(`| A | 화면 q=${text(a.container, 'q')} 주소=${window.location.search} |`);
  a.unmount();

  createDom('http://localhost/list?q=shared');
  const c = mount(createElement(FailureCOverwriteShared));
  console.log(`| C | 화면 q=${text(c.container, 'q')} 주소=${window.location.search} |`);
  c.unmount();

  createDom('http://localhost/list?q=hello&page=2&tag=a&tag=b');
  const store = createListSearchStore(window);
  const s = mount(createElement(DesignSList, { store }));
  console.log(`| S | 화면 q=${text(s.container, 'q')} page=${text(s.container, 'page')} tags=${text(s.container, 'tags')} 주소=${window.location.search} |`);
  s.unmount();
}
console.log('');

console.log('## 시나리오: 버튼 변경 뒤 주소/화면');
{
  createDom('http://localhost/list?q=hello&page=2');
  const a = mount(createElement(FailureAList));
  act(() => a.container.querySelector('[data-testid="set-world"]').click());
  console.log(`| A | 주소=${window.location.search} 화면=${text(a.container, 'q')} |`);
  a.unmount();

  createDom('http://localhost/list?q=hello&page=2');
  const store = createListSearchStore(window);
  const s = mount(createElement(DesignSList, { store }));
  act(() => s.container.querySelector('[data-testid="set-world"]').click());
  console.log(`| S | 주소=${window.location.search} 화면=${text(s.container, 'q')} |`);
  s.unmount();
}
console.log('');

console.log('## 시나리오: 뒤로 가기 뒤 주소/화면');
{
  createDom('http://localhost/list?q=hello&page=2');
  let popA = 0;
  window.addEventListener('popstate', () => {
    popA += 1;
  });
  const a = mount(createElement(FailureAList));
  act(() => a.container.querySelector('[data-testid="set-world"]').click());
  window.history.back();
  await waitForPopstate();
  console.log(`| A | 주소=${window.location.search} 화면=${text(a.container, 'q')} popstate=${popA} |`);
  a.unmount();

  createDom('http://localhost/list?q=hello');
  const c = mount(createElement(FailureCPushOnChangeList));
  act(() => c.container.querySelector('[data-testid="set-world"]').click());
  window.history.back();
  await waitForPopstate();
  console.log(`| C | 주소=${window.location.search} 화면=${text(c.container, 'q')} |`);
  c.unmount();

  createDom('http://localhost/list?q=hello&page=2');
  const store = createListSearchStore(window);
  const s = mount(createElement(DesignSList, { store }));
  act(() => s.container.querySelector('[data-testid="set-world"]').click());
  window.history.back();
  await waitForPopstate();
  console.log(`| S | 주소=${window.location.search} 화면=${text(s.container, 'q')} |`);
  s.unmount();
}
console.log('');

console.log('## 시나리오: 다른 컴포넌트 반영');
{
  createDom('http://localhost/list?q=shared');
  let popB = 0;
  window.addEventListener('popstate', () => {
    popB += 1;
  });
  const b = mount(createElement(FailureBApp));
  act(() => b.container.querySelector('[data-testid="write-other"]').click());
  console.log(`| B | writer=${text(b.container, 'writer-q')} reader=${text(b.container, 'reader-q')} popstate=${popB} |`);
  b.unmount();

  createDom('http://localhost/list?q=shared');
  const store = createListSearchStore(window);
  const s = mount(createElement(DesignSApp, { store }));
  act(() => s.container.querySelector('[data-testid="write-other"]').click());
  console.log(`| S | writer=${text(s.container, 'writer-q')} reader=${text(s.container, 'reader-q')} |`);
  s.unmount();
}
console.log('');

console.log('## 시나리오: history 항목 증가');
{
  createDom('http://localhost/list?q=x');
  let pushCount = 0;
  const original = window.history.pushState.bind(window.history);
  window.history.pushState = (...args) => {
    pushCount += 1;
    return original(...args);
  };
  const c = mount(createElement(StrictMode, null, createElement(FailureCStrictModePush)));
  console.log(`| C StrictMode | pushState=${pushCount} history.length=${window.history.length} |`);
  c.unmount();

  createDom('http://localhost/list?q=');
  const pushDemo = mount(createElement(FailureEPushEveryKeystroke));
  const startPush = window.history.length;
  const pushInput = pushDemo.container.querySelector('[data-testid="q-input"]');
  act(() => setInputValue(pushInput, 'a'));
  act(() => setInputValue(pushInput, 'ab'));
  act(() => setInputValue(pushInput, 'abc'));
  console.log(`| E push 입력3 | history.length ${startPush}→${window.history.length} |`);
  pushDemo.unmount();

  createDom('http://localhost/list?q=');
  const replaceDemo = mount(createElement(FailureEReplaceEveryKeystroke));
  const startReplace = window.history.length;
  const replaceInput = replaceDemo.container.querySelector('[data-testid="q-input"]');
  act(() => setInputValue(replaceInput, 'a'));
  act(() => setInputValue(replaceInput, 'ab'));
  act(() => setInputValue(replaceInput, 'abc'));
  console.log(`| E replace 입력3 | history.length ${startReplace}→${window.history.length} |`);
  replaceDemo.unmount();
}
console.log('');

console.log('## 시나리오: page 없음/잘못됨, 중복 tag');
{
  const missing = new URLSearchParams('');
  const bad = new URLSearchParams('page=abc');
  const tags = new URLSearchParams('tag=a&tag=b');
  console.log(`| D Number(missing)=${parsePageWithNumber(missing)} Number(abc)=${parsePageWithNumber(bad)} get(tag)=${parseTagsWithGet(tags)} |`);
  console.log(`| S readPage(missing)=${readPage(missing, { fallback: 1 })} readPage(abc)=${readPage(bad, { fallback: 1 })} readTags=${readTags(tags).join('|')} |`);
}
console.log('');

console.log('데모 종료');
