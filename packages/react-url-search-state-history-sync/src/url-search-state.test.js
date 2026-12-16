process.env.NODE_ENV = 'development';

// react-dom 로드 전에 JSDOM을 만들어 isInputEventSupported가 true가 되게 한다.
import {
  createDom,
  resetTestResults,
  getTestResults,
  registerTest,
  assert,
  assertEqual,
  assertDeepEqual,
  setInputValue,
  startConsoleErrorCapture,
  stopConsoleErrorCapture,
} from './test-helpers.js';
import { createElement, act, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  FailureAList,
  FailureBApp,
  FailureCOverwriteShared,
  FailureCPushOnChangeList,
  FailureCStrictModePush,
  FailureDPageDisplay,
  FailureDTagDisplay,
  FailureEPushEveryKeystroke,
  FailureEReplaceEveryKeystroke,
  parsePageWithNumber,
  parseTagsWithGet,
} from './failure-designs.js';
import { createSearchParamsStore } from './search-params-store.js';
import { readPage, readTags } from './parse-helpers.js';
import {
  createListSearchStore,
  DesignSList,
  DesignSApp,
} from './success-components.js';

resetTestResults();
startConsoleErrorCapture([
  (text) => text.includes('The above error occurred'),
  (text) => text.includes('Consider adding an error boundary'),
]);

function mount(element) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(element);
  });
  return {
    container,
    root,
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
  const node = container.querySelector(`[data-testid="${testId}"]`);
  return node ? node.textContent : null;
}

function click(container, testId) {
  act(() => {
    container.querySelector(`[data-testid="${testId}"]`).click();
  });
}

// --- 관측: history / popstate 기본 동작 ---

function test_jsdom_history_starts_at_length_1() {
  registerTest('test_jsdom_history_starts_at_length_1');
  createDom('http://localhost/list');
  assertEqual(window.history.length, 1, '새 JSDOM history.length는 1');
}

function test_pushState_three_times_grows_history_to_4() {
  registerTest('test_pushState_three_times_grows_history_to_4');
  createDom('http://localhost/list');
  window.history.pushState({}, '', '/list?a=1');
  window.history.pushState({}, '', '/list?a=2');
  window.history.pushState({}, '', '/list?a=3');
  assertEqual(window.history.length, 4, 'pushState 3회 후 history.length는 4');
}

function test_replaceState_three_times_keeps_history_at_1() {
  registerTest('test_replaceState_three_times_keeps_history_at_1');
  createDom('http://localhost/list');
  window.history.replaceState({}, '', '/list?a=1');
  window.history.replaceState({}, '', '/list?a=2');
  window.history.replaceState({}, '', '/list?a=3');
  assertEqual(window.history.length, 1, 'replaceState 3회 후 history.length는 1(이 jsdom)');
}

async function test_pushState_and_replaceState_do_not_fire_popstate() {
  registerTest('test_pushState_and_replaceState_do_not_fire_popstate');
  createDom('http://localhost/list?q=hello');
  let popCount = 0;
  window.addEventListener('popstate', () => {
    popCount += 1;
  });
  window.history.pushState({}, '', '/list?q=a');
  window.history.replaceState({}, '', '/list?q=b');
  await waitForPopstate();
  assertEqual(popCount, 0, 'pushState·replaceState 뒤 popstate는 0회');
}

// --- 실패 A ---

function test_failureA_mount_reads_q_from_url() {
  registerTest('test_failureA_mount_reads_q_from_url');
  createDom('http://localhost/list?q=hello&page=2');
  const { container, unmount } = mount(createElement(FailureAList));
  assertEqual(text(container, 'q'), 'hello', '실패A 마운트 화면 q=hello');
  unmount();
}

async function test_failureA_back_leaves_screen_stale_after_push_and_setState() {
  registerTest('test_failureA_back_leaves_screen_stale_after_push_and_setState');
  createDom('http://localhost/list?q=hello&page=2');
  let popCount = 0;
  window.addEventListener('popstate', () => {
    popCount += 1;
  });
  const { container, unmount } = mount(createElement(FailureAList));
  click(container, 'set-world');
  assertEqual(text(container, 'q'), 'world', '실패A 클릭 후 화면 world');
  assertEqual(window.location.search, '?q=world', '실패A 클릭 후 주소 ?q=world');
  window.history.back();
  await waitForPopstate();
  assertEqual(window.location.search, '?q=hello&page=2', '실패A 뒤로 가기 주소 ?q=hello&page=2');
  assertEqual(text(container, 'q'), 'world', '실패A 뒤로 가기 화면은 world로 남음');
  assertEqual(popCount, 1, '실패A 뒤로 가기 popstate 1회');
  unmount();
}

// --- 실패 B ---

function test_failureB_writer_change_does_not_update_reader() {
  registerTest('test_failureB_writer_change_does_not_update_reader');
  createDom('http://localhost/list?q=shared');
  let popCount = 0;
  window.addEventListener('popstate', () => {
    popCount += 1;
  });
  const { container, unmount } = mount(createElement(FailureBApp));
  assertEqual(text(container, 'writer-q'), 'shared', '실패B 초기 writer shared');
  assertEqual(text(container, 'reader-q'), 'shared', '실패B 초기 reader shared');
  click(container, 'write-other');
  assertEqual(window.location.search, '?q=other', '실패B Writer pushState 후 주소 ?q=other');
  assertEqual(text(container, 'writer-q'), 'other', '실패B Writer 화면 other');
  assertEqual(text(container, 'reader-q'), 'shared', '실패B Reader 화면은 shared로 남음');
  assertEqual(popCount, 0, '실패B pushState는 popstate 0회');
  unmount();
}

// --- 실패 C ---

function test_failureC_mount_effect_overwrites_shared_url() {
  registerTest('test_failureC_mount_effect_overwrites_shared_url');
  createDom('http://localhost/list?q=shared');
  const { container, unmount } = mount(createElement(FailureCOverwriteShared));
  assertEqual(text(container, 'q'), 'default', '실패C 화면 default');
  assertEqual(window.location.search, '?q=default', '실패C 마운트 effect가 ?q=default로 덮음');
  unmount();
}

function test_failureC_strictmode_pushState_called_twice() {
  registerTest('test_failureC_strictmode_pushState_called_twice');
  createDom('http://localhost/list?q=x');
  let pushCount = 0;
  const original = window.history.pushState.bind(window.history);
  window.history.pushState = (...args) => {
    pushCount += 1;
    return original(...args);
  };
  // StrictMode가 createRoot의 직접 자식일 때만 effect가 이중 실행된다.
  const { unmount } = mount(
    createElement(StrictMode, null, createElement(FailureCStrictModePush))
  );
  assertEqual(pushCount, 2, '실패C StrictMode 마운트에서 pushState 2회');
  assertEqual(window.history.length, 3, '실패C StrictMode 후 history.length 3');
  unmount();
}

async function test_failureC_back_after_click_leaves_screen_stale() {
  registerTest('test_failureC_back_after_click_leaves_screen_stale');
  createDom('http://localhost/list?q=hello');
  const { container, unmount } = mount(createElement(FailureCPushOnChangeList));
  click(container, 'set-world');
  assertEqual(window.location.search, '?q=world', '실패C 클릭 후 주소 ?q=world');
  assertEqual(text(container, 'q'), 'world', '실패C 클릭 후 화면 world');
  window.history.back();
  await waitForPopstate();
  assertEqual(window.location.search, '?q=hello', '실패C 뒤로 가기 주소 ?q=hello');
  assertEqual(text(container, 'q'), 'world', '실패C 뒤로 가기 화면은 world로 남음');
  unmount();
}

// --- 실패 D ---

function test_failureD_number_missing_page_becomes_0() {
  registerTest('test_failureD_number_missing_page_becomes_0');
  createDom('http://localhost/list');
  const params = new URLSearchParams(window.location.search);
  assertEqual(parsePageWithNumber(params), 0, '실패D 없는 page는 Number로 0');
  assertEqual(params.has('page'), false, '실패D 없는 page has=false');
}

function test_failureD_number_empty_page_becomes_0() {
  registerTest('test_failureD_number_empty_page_becomes_0');
  const params = new URLSearchParams('page=');
  assertEqual(params.get('page'), '', "실패D page= 의 get은 ''");
  assertEqual(params.has('page'), true, '실패D page= 의 has=true');
  assertEqual(parsePageWithNumber(params), 0, "실패D Number('')는 0");
}

function test_failureD_number_abc_is_nan() {
  registerTest('test_failureD_number_abc_is_nan');
  const params = new URLSearchParams('page=abc');
  assert(Number.isNaN(parsePageWithNumber(params)), '실패D Number(abc)는 NaN');
}

function test_failureD_number_2abc_is_nan() {
  registerTest('test_failureD_number_2abc_is_nan');
  const params = new URLSearchParams('page=2abc');
  assert(Number.isNaN(parsePageWithNumber(params)), '실패D Number(2abc)는 NaN');
}

function test_failureD_number_negative_and_float() {
  registerTest('test_failureD_number_negative_and_float');
  assertEqual(Number('-1'), -1, "실패D Number('-1')는 -1");
  assertEqual(Number('1.5'), 1.5, "실패D Number('1.5')는 1.5");
}

function test_failureD_get_tag_keeps_only_first() {
  registerTest('test_failureD_get_tag_keeps_only_first');
  const params = new URLSearchParams('tag=a&tag=b');
  assertEqual(parseTagsWithGet(params), 'a', '실패D get(tag)는 첫 값 a만');
  assertDeepEqual(params.getAll('tag'), ['a', 'b'], '실패D getAll은 [a,b]');
}

function test_failureD_component_renders_nan_and_first_tag() {
  registerTest('test_failureD_component_renders_nan_and_first_tag');
  createDom('http://localhost/list');
  const pageMount = mount(createElement(FailureDPageDisplay, { search: 'page=abc' }));
  assertEqual(text(pageMount.container, 'page'), 'NaN', '실패D 화면 page=NaN');
  pageMount.unmount();
  const tagMount = mount(createElement(FailureDTagDisplay, { search: 'tag=a&tag=b' }));
  assertEqual(text(tagMount.container, 'tag'), 'a', '실패D 화면 tag=a만');
  tagMount.unmount();
}

// --- 선택 E: push vs replace 입력 ---

function test_failureE_push_every_keystroke_grows_history() {
  registerTest('test_failureE_push_every_keystroke_grows_history');
  createDom('http://localhost/list?q=');
  const { container, unmount } = mount(createElement(FailureEPushEveryKeystroke));
  const input = container.querySelector('[data-testid="q-input"]');
  const start = window.history.length;
  act(() => {
    setInputValue(input, 'a');
  });
  act(() => {
    setInputValue(input, 'ab');
  });
  act(() => {
    setInputValue(input, 'abc');
  });
  assertEqual(window.history.length, start + 3, '실패E push 입력 3회 후 history.length +3');
  assertEqual(text(container, 'q'), 'abc', '실패E push 화면 abc');
  unmount();
}

function test_failureE_replace_every_keystroke_keeps_history() {
  registerTest('test_failureE_replace_every_keystroke_keeps_history');
  createDom('http://localhost/list?q=');
  const { container, unmount } = mount(createElement(FailureEReplaceEveryKeystroke));
  const input = container.querySelector('[data-testid="q-input"]');
  const start = window.history.length;
  act(() => {
    setInputValue(input, 'a');
  });
  act(() => {
    setInputValue(input, 'ab');
  });
  act(() => {
    setInputValue(input, 'abc');
  });
  assertEqual(window.history.length, start, '실패E replace 입력 3회 후 history.length 유지');
  assertEqual(text(container, 'q'), 'abc', '실패E replace 화면 abc');
  unmount();
}

// --- URLSearchParams 경계 ---

function test_urlsearchparams_roundtrip_special_chars() {
  registerTest('test_urlsearchparams_roundtrip_special_chars');
  const params = new URLSearchParams();
  params.set('q', 'a b&c=d+e');
  const encoded = params.toString();
  const again = new URLSearchParams(encoded);
  assertEqual(again.get('q'), 'a b&c=d+e', "URLSearchParams 'a b&c=d+e' 왕복 보존");
}

function test_urlsearchparams_plus_and_percent20_are_space() {
  registerTest('test_urlsearchparams_plus_and_percent20_are_space');
  assertEqual(new URLSearchParams('q=a+b').get('q'), 'a b', '+는 공백');
  assertEqual(new URLSearchParams('q=a%20b').get('q'), 'a b', '%20은 공백');
}

function test_urlsearchparams_missing_key_is_null() {
  registerTest('test_urlsearchparams_missing_key_is_null');
  assertEqual(new URLSearchParams('').get('q'), null, '없는 키 get은 null');
}

function test_urlsearchparams_invalid_percent_keeps_literal() {
  registerTest('test_urlsearchparams_invalid_percent_keeps_literal');
  assertEqual(new URLSearchParams('q=%').get('q'), '%', '잘못된 % 인코딩은 원문 유지');
}

// --- 파싱 헬퍼 ---

function test_readPage_missing_uses_fallback() {
  registerTest('test_readPage_missing_uses_fallback');
  assertEqual(readPage(new URLSearchParams(''), { fallback: 1 }), 1, 'readPage 없는 page → fallback 1');
}

function test_readPage_empty_uses_fallback() {
  registerTest('test_readPage_empty_uses_fallback');
  assertEqual(readPage(new URLSearchParams('page='), { fallback: 1 }), 1, 'readPage page= → fallback');
}

function test_readPage_rejects_non_integer_and_below_one() {
  registerTest('test_readPage_rejects_non_integer_and_below_one');
  assertEqual(readPage(new URLSearchParams('page=abc'), { fallback: 1 }), 1, 'readPage abc → fallback');
  assertEqual(readPage(new URLSearchParams('page=2abc'), { fallback: 1 }), 1, 'readPage 2abc → fallback');
  assertEqual(readPage(new URLSearchParams('page=1.5'), { fallback: 1 }), 1, 'readPage 1.5 → fallback');
  assertEqual(readPage(new URLSearchParams('page=0'), { fallback: 1 }), 1, 'readPage 0 → fallback');
  assertEqual(readPage(new URLSearchParams('page=-1'), { fallback: 1 }), 1, 'readPage -1 → fallback');
}

function test_readPage_accepts_positive_integer() {
  registerTest('test_readPage_accepts_positive_integer');
  assertEqual(readPage(new URLSearchParams('page=2'), { fallback: 1 }), 2, 'readPage 2 → 2');
  assertEqual(readPage(new URLSearchParams('page=99'), { fallback: 1 }), 99, 'readPage 99 → 99');
}

function test_readTags_getAll_filters_empty_and_dedupes() {
  registerTest('test_readTags_getAll_filters_empty_and_dedupes');
  assertDeepEqual(readTags(new URLSearchParams('tag=a&tag=b')), ['a', 'b'], 'readTags a,b');
  assertDeepEqual(readTags(new URLSearchParams('tag=a&tag=&tag=a&tag=b')), ['a', 'b'], 'readTags 빈값·중복 제거');
  assertDeepEqual(readTags(new URLSearchParams('')), [], 'readTags 없음 → []');
}

// --- 설계 S ---

function test_designS_mount_shared_url_keeps_query() {
  registerTest('test_designS_mount_shared_url_keeps_query');
  createDom('http://localhost/list?q=hello&page=2&tag=a&tag=b');
  const store = createListSearchStore(window);
  const { container, unmount } = mount(createElement(DesignSList, { store }));
  assertEqual(text(container, 'q'), 'hello', '설계S 마운트 q=hello');
  assertEqual(text(container, 'page'), '2', '설계S 마운트 page=2');
  assertEqual(text(container, 'tags'), 'a|b', '설계S 마운트 tags a|b');
  assertEqual(window.location.search, '?q=hello&page=2&tag=a&tag=b', '설계S 공유 URL 유지');
  unmount();
}

function test_designS_push_updates_address_and_screen() {
  registerTest('test_designS_push_updates_address_and_screen');
  createDom('http://localhost/list?q=hello&page=2');
  const store = createListSearchStore(window);
  const { container, unmount } = mount(createElement(DesignSList, { store }));
  click(container, 'set-world');
  assertEqual(window.location.search, '?q=world&page=2', '설계S push 후 주소 q=world, page 보존');
  assertEqual(text(container, 'q'), 'world', '설계S push 후 화면 world');
  unmount();
}

async function test_designS_back_syncs_address_and_screen() {
  registerTest('test_designS_back_syncs_address_and_screen');
  createDom('http://localhost/list?q=hello&page=2');
  const store = createListSearchStore(window);
  const { container, unmount } = mount(createElement(DesignSList, { store }));
  click(container, 'set-world');
  window.history.back();
  await waitForPopstate();
  assertEqual(window.location.search, '?q=hello&page=2', '설계S 뒤로 가기 주소 복원');
  assertEqual(text(container, 'q'), 'hello', '설계S 뒤로 가기 화면 hello');
  unmount();
}

function test_designS_two_components_share_store() {
  registerTest('test_designS_two_components_share_store');
  createDom('http://localhost/list?q=shared');
  const store = createListSearchStore(window);
  const { container, unmount } = mount(createElement(DesignSApp, { store }));
  assertEqual(store.getListenersSize(), 2, '설계S 구독 2');
  click(container, 'write-other');
  assertEqual(window.location.search, '?q=other', '설계S Writer push 후 주소 other');
  assertEqual(text(container, 'writer-q'), 'other', '설계S Writer 화면 other');
  assertEqual(text(container, 'reader-q'), 'other', '설계S Reader도 other');
  unmount();
}

function test_designS_unsubscribe_removes_popstate_listener() {
  registerTest('test_designS_unsubscribe_removes_popstate_listener');
  createDom('http://localhost/list?q=hello');
  let removedPopstate = 0;
  const originalRemove = window.removeEventListener.bind(window);
  window.removeEventListener = (type, listener, options) => {
    if (type === 'popstate') {
      removedPopstate += 1;
    }
    return originalRemove(type, listener, options);
  };
  const store = createListSearchStore(window);
  const { unmount } = mount(createElement(DesignSList, { store }));
  assertEqual(store.getListenersSize(), 1, '설계S 마운트 구독 1');
  assertEqual(store.isPopstateListening(), true, '설계S popstate 리스닝 true');
  unmount();
  assertEqual(store.getListenersSize(), 0, '설계S 언마운트 구독 0');
  assertEqual(store.isPopstateListening(), false, '설계S 언마운트 후 리스닝 false');
  assertEqual(removedPopstate, 1, '설계S 언마운트 시 popstate removeEventListener 1회');
}

async function test_designS_unmounted_store_ignores_popstate() {
  registerTest('test_designS_unmounted_store_ignores_popstate');
  createDom('http://localhost/list?q=hello');
  const store = createListSearchStore(window);
  let notifyCount = 0;
  const stop = store.subscribe(() => {
    notifyCount += 1;
  });
  store.push((params) => {
    params.set('q', 'mid');
  });
  assertEqual(notifyCount, 1, '설계S push 직후 직접 알림 1');
  stop();
  window.history.pushState({}, '', '/list?q=gone');
  window.history.back();
  await waitForPopstate();
  assertEqual(notifyCount, 1, '설계S 구독 해제 후 popstate 알림 없음');
  assertEqual(store.isPopstateListening(), false, '설계S 구독 0이면 리스너 제거');
}

function test_designS_push_notifies_without_popstate() {
  registerTest('test_designS_push_notifies_without_popstate');
  createDom('http://localhost/list?q=hello&hashkeep=1');
  const store = createSearchParamsStore(window);
  let popCount = 0;
  window.addEventListener('popstate', () => {
    popCount += 1;
  });
  let notifyCount = 0;
  store.subscribe(() => {
    notifyCount += 1;
  });
  store.push((params) => {
    params.set('q', 'world');
  });
  assertEqual(popCount, 0, '설계S 자기 push는 popstate 0');
  assertEqual(notifyCount, 1, '설계S 자기 push 뒤 직접 알림 1');
  assertEqual(window.location.search, '?q=world&hashkeep=1', '설계S 다른 파라미터 보존');
}

function test_designS_preserves_pathname_hash_and_other_params() {
  registerTest('test_designS_preserves_pathname_hash_and_other_params');
  createDom('http://localhost/list?q=hello&page=2#section');
  const store = createSearchParamsStore(window);
  store.replace((params) => {
    params.set('q', 'draft');
  });
  assertEqual(window.location.pathname, '/list', '설계S pathname 보존');
  assertEqual(window.location.hash, '#section', '설계S hash 보존');
  assertEqual(window.location.search, '?q=draft&page=2', '설계S page 보존·q만 변경');
}

function test_designS_replace_does_not_grow_history() {
  registerTest('test_designS_replace_does_not_grow_history');
  createDom('http://localhost/list?q=');
  const store = createListSearchStore(window);
  const { container, unmount } = mount(createElement(DesignSList, { store }));
  const start = window.history.length;
  const input = container.querySelector('[data-testid="q-input"]');
  act(() => {
    setInputValue(input, 'a');
  });
  act(() => {
    setInputValue(input, 'ab');
  });
  assertEqual(window.history.length, start, '설계S replace 입력은 history 증가 없음');
  assertEqual(text(container, 'q'), 'ab', '설계S replace 화면 ab');
  unmount();
}

function test_designS_getServerSnapshot_returns_empty_string() {
  registerTest('test_designS_getServerSnapshot_returns_empty_string');
  createDom('http://localhost/list?q=hello');
  const store = createSearchParamsStore(window);
  assertEqual(store.getServerSnapshot(), '', '설계S getServerSnapshot은 빈 문자열');
}

function test_designS_getSnapshot_is_location_search_string() {
  registerTest('test_designS_getSnapshot_is_location_search_string');
  createDom('http://localhost/list?q=hello&page=2');
  const store = createSearchParamsStore(window);
  assertEqual(store.getSnapshot(), '?q=hello&page=2', '설계S getSnapshot은 search 문자열');
}

function test_designS_read_helpers_on_bad_page_and_tags() {
  registerTest('test_designS_read_helpers_on_bad_page_and_tags');
  createDom('http://localhost/list?page=abc&tag=a&tag=b');
  const store = createListSearchStore(window);
  const { container, unmount } = mount(createElement(DesignSList, { store }));
  assertEqual(text(container, 'page'), '1', '설계S 잘못된 page는 fallback 1');
  assertEqual(text(container, 'tags'), 'a|b', '설계S 중복 tag는 a|b');
  unmount();
}

function test_createSearchParamsStore_requires_window() {
  registerTest('test_createSearchParamsStore_requires_window');
  let threw = false;
  try {
    createSearchParamsStore(null);
  } catch (err) {
    threw = err instanceof TypeError;
  }
  assert(threw, 'createSearchParamsStore(null)은 TypeError');
}

async function test_designS_tags_mount_subscribe_push_back() {
  registerTest('test_designS_tags_mount_subscribe_push_back');
  createDom('http://localhost/list?tag=a&tag=b');
  const store = createListSearchStore(window);
  const { container, unmount } = mount(createElement(DesignSList, { store }));
  assertEqual(text(container, 'tags'), 'a|b', '설계S mount tags a|b');
  assertEqual(store.getListenersSize(), 1, '설계S mount 구독 1');
  act(() => {
    store.push((params) => {
      params.delete('tag');
      params.append('tag', 'c');
      params.append('tag', 'd');
    });
  });
  assertEqual(text(container, 'tags'), 'c|d', '설계S push 후 tags c|d');
  window.history.back();
  await waitForPopstate();
  assertEqual(text(container, 'tags'), 'a|b', '설계S back 후 tags a|b');
  unmount();
  assertEqual(store.getListenersSize(), 0, '설계S 언마운트 구독 0');
}

async function run() {
  test_jsdom_history_starts_at_length_1();
  test_pushState_three_times_grows_history_to_4();
  test_replaceState_three_times_keeps_history_at_1();
  await test_pushState_and_replaceState_do_not_fire_popstate();

  test_failureA_mount_reads_q_from_url();
  await test_failureA_back_leaves_screen_stale_after_push_and_setState();

  test_failureB_writer_change_does_not_update_reader();

  test_failureC_mount_effect_overwrites_shared_url();
  test_failureC_strictmode_pushState_called_twice();
  await test_failureC_back_after_click_leaves_screen_stale();

  test_failureD_number_missing_page_becomes_0();
  test_failureD_number_empty_page_becomes_0();
  test_failureD_number_abc_is_nan();
  test_failureD_number_2abc_is_nan();
  test_failureD_number_negative_and_float();
  test_failureD_get_tag_keeps_only_first();
  test_failureD_component_renders_nan_and_first_tag();

  test_failureE_push_every_keystroke_grows_history();
  test_failureE_replace_every_keystroke_keeps_history();

  test_urlsearchparams_roundtrip_special_chars();
  test_urlsearchparams_plus_and_percent20_are_space();
  test_urlsearchparams_missing_key_is_null();
  test_urlsearchparams_invalid_percent_keeps_literal();

  test_readPage_missing_uses_fallback();
  test_readPage_empty_uses_fallback();
  test_readPage_rejects_non_integer_and_below_one();
  test_readPage_accepts_positive_integer();
  test_readTags_getAll_filters_empty_and_dedupes();

  test_designS_mount_shared_url_keeps_query();
  test_designS_push_updates_address_and_screen();
  await test_designS_back_syncs_address_and_screen();
  test_designS_two_components_share_store();
  test_designS_unsubscribe_removes_popstate_listener();
  await test_designS_unmounted_store_ignores_popstate();
  test_designS_push_notifies_without_popstate();
  test_designS_preserves_pathname_hash_and_other_params();
  test_designS_replace_does_not_grow_history();
  test_designS_getServerSnapshot_returns_empty_string();
  test_designS_getSnapshot_is_location_search_string();
  test_designS_read_helpers_on_bad_page_and_tags();
  test_createSearchParamsStore_requires_window();
  await test_designS_tags_mount_subscribe_push_back();

  const { results, failedTests, unexpectedConsoleErrors } = getTestResults();
  const passCount = results.filter((line) => line.startsWith('PASS:')).length;
  if (unexpectedConsoleErrors.length > 0) {
    console.error('Unexpected console.error count:', unexpectedConsoleErrors.length);
    for (const err of unexpectedConsoleErrors) {
      console.error('  ', err);
    }
  }
  const extraFail = unexpectedConsoleErrors.length;
  const totalFail = failedTests + extraFail;
  console.log(`PASS ${passCount} FAIL ${totalFail}`);
  stopConsoleErrorCapture();
  if (totalFail > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error(err);
  stopConsoleErrorCapture();
  process.exit(1);
});
