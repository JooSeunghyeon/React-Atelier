process.env.NODE_ENV = 'development';

import { createElement, act } from 'react';
import { createRoot } from 'react-dom/client';
import {
  createDom,
  clearStorage,
  resetTestResults,
  getTestResults,
  registerTest,
  assert,
  assertEqual,
  assertDeepEqual,
  startConsoleErrorCapture,
  stopConsoleErrorCapture,
  dispatchStorageEvent,
} from './test-helpers.js';
import {
  FailureATheme,
  FailureBTheme,
  FailureCTheme,
  FailureDApp,
  FailureETheme,
} from './failure-designs.js';
import {
  measureUndefinedRoundTrip,
  measureDateRoundTrip,
  measureSetRoundTrip,
  measureMapRoundTrip,
  measureNaNRoundTrip,
} from './serialization-loss.js';
import { createStorageStore } from './storage-store.js';
import { usePersistedState } from './use-persisted-state.js';
import {
  createThemeStore,
  DesignSTheme,
  DesignSApp,
  DesignSQuotaTheme,
} from './success-components.js';

resetTestResults();
startConsoleErrorCapture([
  (text) => text.includes('QuotaExceededError'),
  (text) => text.includes('storage quota'),
  (text) => text.includes('The above error occurred'),
  (text) => text.includes('ErrorBoundary'),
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

function test_failureA_write_before_read_overwrites_storage() {
  registerTest('test_failureA_write_before_read_overwrites_storage');
  createDom();
  window.localStorage.setItem('theme', JSON.stringify('dark'));
  const logs = [];
  const { container, unmount } = mount(
    createElement(FailureATheme, { storageKey: 'theme', fallback: 'light', logs })
  );
  assertDeepEqual(
    logs,
    ['render light', 'write light', 'read "light"'],
    '실패A 로그 순서: render light, write light, read "light"'
  );
  assertEqual(container.querySelector('[data-testid="theme"]').textContent, 'light', '실패A 화면은 light');
  assertEqual(window.localStorage.getItem('theme'), '"light"', '실패A 저장값은 "light"로 소실');
  unmount();
}

function test_failureB_read_late_first_commit_flash() {
  registerTest('test_failureB_read_late_first_commit_flash');
  createDom();
  window.localStorage.setItem('theme', JSON.stringify('dark'));
  const logs = [];
  const commitLog = [];
  const { container, unmount } = mount(
    createElement(FailureBTheme, { storageKey: 'theme', fallback: 'light', logs, commitLog })
  );
  assertDeepEqual(
    logs,
    ['render light', 'read "dark"', 'write light', 'render dark', 'write dark'],
    '실패B 로그 순서'
  );
  assertDeepEqual(commitLog, ['light', 'dark'], '실패B 커밋 DOM 텍스트: light 다음 dark (깜빡임)');
  assertEqual(container.querySelector('[data-testid="theme"]').textContent, 'dark', '실패B 최종 화면 dark');
  assertEqual(window.localStorage.getItem('theme'), '"dark"', '실패B 최종 저장 dark');
  unmount();
}

function test_failureB_brief_default_write_observed_in_logs() {
  registerTest('test_failureB_brief_default_write_observed_in_logs');
  createDom();
  window.localStorage.setItem('theme', JSON.stringify('dark'));
  const logs = [];
  const commitLog = [];
  const { unmount } = mount(
    createElement(FailureBTheme, { storageKey: 'theme', fallback: 'light', logs, commitLog })
  );
  assert(logs.includes('write light'), '실패B 저장소에 기본값 light가 잠깐 쓰임');
  assertEqual(logs.indexOf('write light') < logs.indexOf('write dark'), true, '실패B write light가 write dark보다 먼저');
  unmount();
}

function test_failureC_corrupt_json_throws_and_empties_root() {
  registerTest('test_failureC_corrupt_json_throws_and_empties_root');
  createDom();
  window.localStorage.setItem('theme', '{bad');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  let thrown = null;
  try {
    act(() => {
      root.render(createElement(FailureCTheme, { storageKey: 'theme', fallback: 'light' }));
    });
  } catch (err) {
    thrown = err;
  }
  assert(thrown instanceof SyntaxError, '실패C 손상 JSON에서 SyntaxError');
  assertEqual(container.innerHTML, '', '실패C 루트 innerHTML이 비어 있음');
  act(() => {
    root.unmount();
  });
  document.body.removeChild(container);
}

function test_failureC_undefined_string_throws() {
  registerTest('test_failureC_undefined_string_throws');
  createDom();
  window.localStorage.setItem('theme', 'undefined');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  let thrown = null;
  try {
    act(() => {
      root.render(createElement(FailureCTheme, { storageKey: 'theme', fallback: 'light' }));
    });
  } catch (err) {
    thrown = err;
  }
  assert(thrown instanceof SyntaxError, '실패C "undefined" 문자열에서 SyntaxError');
  assertEqual(container.innerHTML, '', '실패C "undefined"에서도 루트가 빔');
  act(() => {
    root.unmount();
  });
  document.body.removeChild(container);
}

function test_failureD_same_tab_independent_state() {
  registerTest('test_failureD_same_tab_independent_state');
  createDom();
  window.localStorage.setItem('theme', JSON.stringify('light'));
  const { container, unmount } = mount(createElement(FailureDApp, { storageKey: 'theme' }));
  assertEqual(container.querySelector('[data-testid="header-theme"]').textContent, 'light', '실패D 초기 header light');
  assertEqual(container.querySelector('[data-testid="panel-theme"]').textContent, 'light', '실패D 초기 panel light');
  act(() => {
    container.querySelector('[data-testid="panel-set-dark"]').click();
  });
  assertEqual(container.querySelector('[data-testid="panel-theme"]').textContent, 'dark', '실패D panel은 dark');
  assertEqual(container.querySelector('[data-testid="header-theme"]').textContent, 'light', '실패D header는 갱신을 모름(light 유지)');
  assertEqual(window.localStorage.getItem('theme'), '"dark"', '실패D 저장은 panel이 쓴 dark');
  unmount();
}

function test_failureD_last_writer_overwrites() {
  registerTest('test_failureD_last_writer_overwrites');
  createDom();
  window.localStorage.setItem('theme', JSON.stringify('light'));
  const { container, unmount } = mount(createElement(FailureDApp, { storageKey: 'theme' }));
  act(() => {
    container.querySelector('[data-testid="panel-set-dark"]').click();
  });
  act(() => {
    container.querySelector('[data-testid="header-toggle"]').click();
  });
  assertEqual(container.querySelector('[data-testid="header-theme"]').textContent, 'dark', '실패D header toggle 후 header dark');
  assertEqual(container.querySelector('[data-testid="panel-theme"]').textContent, 'dark', '실패D panel은 여전히 자체 dark');
  assertEqual(window.localStorage.getItem('theme'), '"dark"', '실패D 마지막 쓴 header 값 dark가 저장');
  act(() => {
    container.querySelector('[data-testid="panel-set-light"]').click();
  });
  assertEqual(window.localStorage.getItem('theme'), '"light"', '실패D panel light가 저장을 덮음');
  assertEqual(container.querySelector('[data-testid="header-theme"]').textContent, 'dark', '실패D header 화면은 여전히 dark');
  unmount();
}

function test_failureE_quota_click_keeps_screen_and_reports_error() {
  registerTest('test_failureE_quota_click_keeps_screen_and_reports_error');
  createDom({ storageQuota: 20 });
  const nextValue = 'x'.repeat(30);
  const { container, unmount } = mount(
    createElement(FailureETheme, { storageKey: 'theme', fallback: 'ok', nextValue })
  );
  const windowErrors = [];
  const onError = (event) => {
    windowErrors.push({
      message: event.message,
      errorName: event.error ? event.error.name : null,
    });
    event.preventDefault();
  };
  window.addEventListener('error', onError);
  let actError = null;
  try {
    act(() => {
      container.querySelector('[data-testid="save"]').click();
    });
  } catch (err) {
    actError = err;
  }
  window.removeEventListener('error', onError);
  assertEqual(actError, null, '실패E act는 예외를 다시 던지지 않음');
  assertEqual(container.querySelector('[data-testid="theme"]').textContent, 'ok', '실패E 화면 값 유지(ok)');
  assertEqual(window.localStorage.getItem('theme'), null, '실패E 용량 초과로 값 미저장');
  assertEqual(windowErrors.length, 1, '실패E window error 이벤트 1회');
  assertEqual(windowErrors[0].errorName, 'QuotaExceededError', '실패E error.name은 QuotaExceededError');
  unmount();
}

function test_serialization_undefined_becomes_undefined_string() {
  registerTest('test_serialization_undefined_becomes_undefined_string');
  createDom();
  const result = measureUndefinedRoundTrip(window.localStorage);
  assertEqual(result.stringifyResultType, 'undefined', 'JSON.stringify(undefined) 결과는 undefined');
  assertEqual(result.stored, 'undefined', 'setItem 후 저장 문자열은 "undefined"');
  assertEqual(result.parseError, 'SyntaxError', 'JSON.parse("undefined")는 SyntaxError');
}

function test_serialization_date_becomes_string() {
  registerTest('test_serialization_date_becomes_string');
  createDom();
  const result = measureDateRoundTrip(window.localStorage);
  assertEqual(result.stored, '"2020-01-01T00:00:00.000Z"', 'Date는 ISO 문자열로 저장');
  assertEqual(result.parsed, '2020-01-01T00:00:00.000Z', '다시 읽으면 문자열');
  assertEqual(result.parsedType, 'string', 'Date roundtrip 타입은 string');
}

function test_serialization_set_becomes_empty_object() {
  registerTest('test_serialization_set_becomes_empty_object');
  createDom();
  const result = measureSetRoundTrip(window.localStorage);
  assertEqual(result.stored, '{}', 'Set는 {}로 저장');
  assertDeepEqual(result.parsed, {}, 'Set roundtrip 값은 {}');
}

function test_serialization_map_becomes_empty_object() {
  registerTest('test_serialization_map_becomes_empty_object');
  createDom();
  const result = measureMapRoundTrip(window.localStorage);
  assertEqual(result.stored, '{}', 'Map는 {}로 저장');
  assertDeepEqual(result.parsed, {}, 'Map roundtrip 값은 {}');
}

function test_serialization_nan_becomes_null() {
  registerTest('test_serialization_nan_becomes_null');
  createDom();
  const result = measureNaNRoundTrip(window.localStorage);
  assertEqual(result.stored, 'null', 'NaN은 null로 저장');
  assertEqual(result.parsed, null, 'NaN roundtrip 값은 null');
}

function test_same_window_storage_event_count_is_zero() {
  registerTest('test_same_window_storage_event_count_is_zero');
  createDom();
  let count = 0;
  window.addEventListener('storage', () => {
    count += 1;
  });
  window.localStorage.setItem('k', '1');
  assertEqual(count, 0, '같은 window setItem의 storage 이벤트는 0회');
}

function test_quota_exceeded_does_not_store() {
  registerTest('test_quota_exceeded_does_not_store');
  createDom({ storageQuota: 20 });
  let errName = null;
  try {
    window.localStorage.setItem('k', 'x'.repeat(30));
  } catch (err) {
    errName = err.name;
  }
  assertEqual(errName, 'QuotaExceededError', 'storageQuota 20에서 30자 setItem은 QuotaExceededError');
  assertEqual(window.localStorage.getItem('k'), null, '용량 초과 시 getItem은 null');
}

function test_designS_mount_uses_stored_dark_no_flash() {
  registerTest('test_designS_mount_uses_stored_dark_no_flash');
  createDom();
  window.localStorage.setItem('theme', JSON.stringify('dark'));
  const store = createThemeStore(window.localStorage, 'theme', 'light');
  const commitLog = [];
  const { container, unmount } = mount(createElement(DesignSTheme, { store, commitLog }));
  assertEqual(container.querySelector('[data-testid="theme"]').textContent, 'dark', '설계S 첫 화면부터 dark');
  assertDeepEqual(commitLog, ['dark'], '설계S 커밋 DOM은 dark만 (깜빡임 없음)');
  assertEqual(window.localStorage.getItem('theme'), '"dark"', '설계S 저장값 유지 dark');
  unmount();
}

function test_designS_corrupt_json_uses_fallback_keeps_raw() {
  registerTest('test_designS_corrupt_json_uses_fallback_keeps_raw');
  createDom();
  window.localStorage.setItem('theme', '{bad');
  const store = createThemeStore(window.localStorage, 'theme', 'light');
  const { container, unmount } = mount(createElement(DesignSTheme, { store }));
  assertEqual(container.querySelector('[data-testid="theme"]').textContent, 'light', '설계S 손상 값이면 fallback light');
  assertEqual(container.querySelector('[data-testid="status-ok"]').textContent, 'false', '설계S 손상 시 status.ok false');
  assertEqual(container.querySelector('[data-testid="status-error"]').textContent, 'SyntaxError', '설계S 손상 시 SyntaxError');
  assertEqual(window.localStorage.getItem('theme'), '{bad', '설계S는 손상 원문을 덮어쓰지 않음');
  unmount();
}

function test_designS_undefined_string_uses_fallback_keeps_raw() {
  registerTest('test_designS_undefined_string_uses_fallback_keeps_raw');
  createDom();
  window.localStorage.setItem('theme', 'undefined');
  const store = createThemeStore(window.localStorage, 'theme', 'light');
  const snap = store.getSnapshot();
  assertEqual(snap.value, 'light', '설계S "undefined" 문자열은 fallback');
  assertEqual(snap.status.ok, false, '설계S "undefined" status.ok false');
  assertEqual(window.localStorage.getItem('theme'), 'undefined', '설계S "undefined" 원문 유지');
}

function test_designS_same_tab_two_components_sync() {
  registerTest('test_designS_same_tab_two_components_sync');
  createDom();
  window.localStorage.setItem('theme', JSON.stringify('light'));
  const store = createThemeStore(window.localStorage, 'theme', 'light');
  const { container, unmount } = mount(createElement(DesignSApp, { store }));
  act(() => {
    container.querySelector('[data-testid="panel-set-dark"]').click();
  });
  assertEqual(container.querySelector('[data-testid="panel-theme"]').textContent, 'dark', '설계S panel dark');
  assertEqual(container.querySelector('[data-testid="header-theme"]').textContent, 'dark', '설계S header도 함께 dark');
  assertEqual(window.localStorage.getItem('theme'), '"dark"', '설계S 저장 dark');
  unmount();
}

function test_designS_quota_keeps_screen_exposes_error() {
  registerTest('test_designS_quota_keeps_screen_exposes_error');
  createDom({ storageQuota: 20 });
  const store = createStorageStore(window.localStorage, 'theme', { fallback: 'ok' });
  const nextValue = 'x'.repeat(30);
  const { container, unmount } = mount(createElement(DesignSQuotaTheme, { store, nextValue }));
  act(() => {
    container.querySelector('[data-testid="save"]').click();
  });
  assertEqual(container.querySelector('[data-testid="theme"]').textContent, nextValue, '설계S 용량 초과 후에도 화면 값 유지');
  assertEqual(container.querySelector('[data-testid="save-status"]').textContent, 'QuotaExceededError', '설계S 저장 실패 표시');
  assertEqual(window.localStorage.getItem('theme'), null, '설계S 용량 초과 시 미저장');
  unmount();
}

function test_designS_undefined_set_removes_item() {
  registerTest('test_designS_undefined_set_removes_item');
  createDom();
  window.localStorage.setItem('theme', JSON.stringify('dark'));
  const store = createThemeStore(window.localStorage, 'theme', 'light');
  const { container, unmount } = mount(createElement(DesignSTheme, { store }));
  act(() => {
    container.querySelector('[data-testid="clear-undefined"]').click();
  });
  assertEqual(window.localStorage.getItem('theme'), null, '설계S undefined 저장은 removeItem');
  assertEqual(container.querySelector('[data-testid="theme"]').textContent, 'light', '설계S remove 후 fallback light');
  unmount();
}

function test_designS_cross_tab_storage_event() {
  registerTest('test_designS_cross_tab_storage_event');
  createDom();
  window.localStorage.setItem('theme', JSON.stringify('light'));
  const store = createThemeStore(window.localStorage, 'theme', 'light');
  const { container, unmount } = mount(createElement(DesignSTheme, { store }));
  window.localStorage.setItem('theme', JSON.stringify('dark'));
  act(() => {
    dispatchStorageEvent({
      key: 'theme',
      newValue: JSON.stringify('dark'),
      storageArea: window.localStorage,
    });
  });
  assertEqual(container.querySelector('[data-testid="theme"]').textContent, 'dark', '설계S storage 이벤트로 dark 반영');
  unmount();
}

function test_designS_storage_event_key_null_clear() {
  registerTest('test_designS_storage_event_key_null_clear');
  createDom();
  window.localStorage.setItem('theme', JSON.stringify('dark'));
  const store = createThemeStore(window.localStorage, 'theme', 'light');
  const { container, unmount } = mount(createElement(DesignSTheme, { store }));
  window.localStorage.clear();
  act(() => {
    dispatchStorageEvent({
      key: null,
      newValue: null,
      storageArea: window.localStorage,
    });
  });
  assertEqual(container.querySelector('[data-testid="theme"]').textContent, 'light', '설계S key null(clear) 후 fallback');
  unmount();
}

function test_designS_unsubscribe_ignores_later_storage_event() {
  registerTest('test_designS_unsubscribe_ignores_later_storage_event');
  createDom();
  window.localStorage.setItem('theme', JSON.stringify('light'));
  const store = createThemeStore(window.localStorage, 'theme', 'light');
  const { container, unmount } = mount(createElement(DesignSTheme, { store }));
  assertEqual(store.getListenersSize(), 1, '설계S 구독 중 listener 1');
  assertEqual(store.isStorageListening(), true, '설계S 구독 중 storage listening');
  unmount();
  assertEqual(store.getListenersSize(), 0, '설계S 언마운트 후 listener 0');
  assertEqual(store.isStorageListening(), false, '설계S 언마운트 후 storage listening 해제');
  window.localStorage.setItem('theme', JSON.stringify('dark'));
  act(() => {
    dispatchStorageEvent({
      key: 'theme',
      newValue: JSON.stringify('dark'),
      storageArea: window.localStorage,
    });
  });
  assertEqual(container.querySelector('[data-testid="theme"]'), null, '설계S 언마운트 후 DOM 없음');
  assertEqual(store.getSnapshot().value, 'dark', '설계S 저장소는 dark지만 구독 반응 없음(리스너 0)');
}

function test_designS_ignores_other_key_storage_event() {
  registerTest('test_designS_ignores_other_key_storage_event');
  createDom();
  window.localStorage.setItem('theme', JSON.stringify('light'));
  const store = createThemeStore(window.localStorage, 'theme', 'light');
  const { container, unmount } = mount(createElement(DesignSTheme, { store }));
  act(() => {
    dispatchStorageEvent({
      key: 'other',
      newValue: JSON.stringify('dark'),
      storageArea: window.localStorage,
    });
  });
  assertEqual(container.querySelector('[data-testid="theme"]').textContent, 'light', '설계S 다른 key storage 이벤트 무시');
  unmount();
}

function test_designS_other_key_event_does_not_drop_quota_memory() {
  registerTest('test_designS_other_key_event_does_not_drop_quota_memory');
  createDom({ storageQuota: 20 });
  const store = createStorageStore(window.localStorage, 'theme', { fallback: 'ok' });
  const nextValue = 'x'.repeat(30);
  const { container, unmount } = mount(createElement(DesignSQuotaTheme, { store, nextValue }));
  act(() => {
    container.querySelector('[data-testid="save"]').click();
  });
  assertEqual(container.querySelector('[data-testid="theme"]').textContent, nextValue, '설계S 용량 실패 후 메모리 값 유지');
  act(() => {
    dispatchStorageEvent({
      key: 'other',
      newValue: '1',
      storageArea: window.localStorage,
    });
  });
  assertEqual(
    container.querySelector('[data-testid="theme"]').textContent,
    nextValue,
    '설계S 다른 key 이벤트는 용량 실패 메모리를 버리지 않음'
  );
  assertEqual(
    container.querySelector('[data-testid="save-status"]').textContent,
    'QuotaExceededError',
    '설계S 다른 key 이벤트 후에도 저장 실패 상태 유지'
  );
  unmount();
}

function test_designS_getSnapshot_cache_same_raw() {
  registerTest('test_designS_getSnapshot_cache_same_raw');
  createDom();
  window.localStorage.setItem('theme', JSON.stringify('dark'));
  const store = createThemeStore(window.localStorage, 'theme', 'light');
  const a = store.getSnapshot();
  const b = store.getSnapshot();
  assertEqual(a, b, '설계S raw가 같으면 같은 스냅샷 객체');
  assertEqual(a.value, 'dark', '설계S 캐시 스냅샷 값 dark');
}

function test_designS_set_rejects_unserializable_set() {
  registerTest('test_designS_set_rejects_unserializable_set');
  createDom();
  const store = createStorageStore(window.localStorage, 'tags', {
    fallback: [],
    serialize: (value) => {
      if (value instanceof Set) {
        return undefined;
      }
      return JSON.stringify(value);
    },
    parse: JSON.parse,
  });
  const status = store.set(new Set([1, 2]));
  assertEqual(status.ok, false, '설계S Set 기본 serialize 거부는 ok false');
  assertEqual(status.error, 'SerializeError', '설계S SerializeError');
  assertDeepEqual(store.getSnapshot().value, [], '설계S 거부 시 이전/fallback 유지');
  assertEqual(window.localStorage.getItem('tags'), null, '설계S 거부 시 저장 없음');
}

function test_designS_custom_serialize_parse_set_as_array() {
  registerTest('test_designS_custom_serialize_parse_set_as_array');
  createDom();
  const store = createStorageStore(window.localStorage, 'tags', {
    fallback: new Set(),
    serialize: (value) => JSON.stringify([...value]),
    parse: (raw) => new Set(JSON.parse(raw)),
    validate: (value) => value instanceof Set,
  });
  const status = store.set(new Set(['a', 'b']));
  assertEqual(status.ok, true, '설계S 명시적 Set serialize 성공');
  assertEqual(window.localStorage.getItem('tags'), '["a","b"]', '설계S Set을 배열로 저장');
  const snap = store.getSnapshot();
  assert(snap.value instanceof Set, '설계S 다시 읽은 값은 Set');
  assertDeepEqual([...snap.value], ['a', 'b'], '설계S Set 내용 유지');
}

function test_designS_validate_failure_keeps_raw() {
  registerTest('test_designS_validate_failure_keeps_raw');
  createDom();
  window.localStorage.setItem('theme', JSON.stringify('neon'));
  const store = createThemeStore(window.localStorage, 'theme', 'light');
  const snap = store.getSnapshot();
  assertEqual(snap.value, 'light', '설계S validate 실패 시 fallback');
  assertEqual(snap.status.error, 'ValidationError', '설계S ValidationError');
  assertEqual(window.localStorage.getItem('theme'), '"neon"', '설계S validate 실패 원문 유지');
}

function test_designS_getServerSnapshot_returns_fallback() {
  registerTest('test_designS_getServerSnapshot_returns_fallback');
  createDom();
  const store = createThemeStore(window.localStorage, 'theme', 'light');
  const server = store.getServerSnapshot();
  assertEqual(server.value, 'light', '설계S getServerSnapshot은 fallback');
  assertEqual(server.status.source, 'server', '설계S server source');
}

function test_designS_toggle_persists() {
  registerTest('test_designS_toggle_persists');
  createDom();
  window.localStorage.setItem('theme', JSON.stringify('light'));
  const store = createThemeStore(window.localStorage, 'theme', 'light');
  const { container, unmount } = mount(createElement(DesignSTheme, { store }));
  act(() => {
    container.querySelector('[data-testid="toggle"]').click();
  });
  assertEqual(container.querySelector('[data-testid="theme"]').textContent, 'dark', '설계S toggle 후 dark');
  assertEqual(window.localStorage.getItem('theme'), '"dark"', '설계S toggle 저장');
  unmount();
}

function test_comparison_mount_stored_dark_screen_and_storage() {
  registerTest('test_comparison_mount_stored_dark_screen_and_storage');
  createDom();
  window.localStorage.setItem('theme', JSON.stringify('dark'));
  const logsA = [];
  const mountedA = mount(createElement(FailureATheme, { logs: logsA }));
  const screenA = mountedA.container.querySelector('[data-testid="theme"]').textContent;
  const storageA = window.localStorage.getItem('theme');
  mountedA.unmount();

  createDom();
  window.localStorage.setItem('theme', JSON.stringify('dark'));
  const logsB = [];
  const commitB = [];
  const mountedB = mount(createElement(FailureBTheme, { logs: logsB, commitLog: commitB }));
  const screenB = mountedB.container.querySelector('[data-testid="theme"]').textContent;
  const storageB = window.localStorage.getItem('theme');
  mountedB.unmount();

  createDom();
  window.localStorage.setItem('theme', JSON.stringify('dark'));
  const store = createThemeStore(window.localStorage, 'theme', 'light');
  const commitS = [];
  const mountedS = mount(createElement(DesignSTheme, { store, commitLog: commitS }));
  const screenS = mountedS.container.querySelector('[data-testid="theme"]').textContent;
  const storageS = window.localStorage.getItem('theme');
  mountedS.unmount();

  assertEqual(screenA, 'light', '비교 마운트A 화면 light');
  assertEqual(storageA, '"light"', '비교 마운트A 저장 light');
  assertEqual(screenB, 'dark', '비교 마운트B 화면 dark');
  assertEqual(storageB, '"dark"', '비교 마운트B 저장 dark');
  assertEqual(screenS, 'dark', '비교 마운트S 화면 dark');
  assertEqual(storageS, '"dark"', '비교 마운트S 저장 dark');
}

function test_comparison_first_commit_text() {
  registerTest('test_comparison_first_commit_text');
  createDom();
  window.localStorage.setItem('theme', JSON.stringify('dark'));
  const commitB = [];
  const mountedB = mount(createElement(FailureBTheme, { logs: [], commitLog: commitB }));
  mountedB.unmount();
  createDom();
  window.localStorage.setItem('theme', JSON.stringify('dark'));
  const store = createThemeStore(window.localStorage, 'theme', 'light');
  const commitS = [];
  const mountedS = mount(createElement(DesignSTheme, { store, commitLog: commitS }));
  mountedS.unmount();
  assertEqual(commitB[0], 'light', '비교 첫 커밋B는 light');
  assertEqual(commitS[0], 'dark', '비교 첫 커밋S는 dark');
}

function test_comparison_corrupt_mount() {
  registerTest('test_comparison_corrupt_mount');
  createDom();
  window.localStorage.setItem('theme', '{bad');
  let thrownC = null;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    act(() => {
      root.render(createElement(FailureCTheme));
    });
  } catch (err) {
    thrownC = err.name;
  }
  const htmlC = container.innerHTML;
  act(() => root.unmount());
  document.body.removeChild(container);

  createDom();
  window.localStorage.setItem('theme', '{bad');
  const store = createThemeStore(window.localStorage, 'theme', 'light');
  const mountedS = mount(createElement(DesignSTheme, { store }));
  const screenS = mountedS.container.querySelector('[data-testid="theme"]').textContent;
  const rawS = window.localStorage.getItem('theme');
  mountedS.unmount();

  assertEqual(thrownC, 'SyntaxError', '비교 손상C는 SyntaxError');
  assertEqual(htmlC, '', '비교 손상C 루트 빔');
  assertEqual(screenS, 'light', '비교 손상S는 fallback 화면');
  assertEqual(rawS, '{bad', '비교 손상S 원문 유지');
}

function test_comparison_same_tab_two_components() {
  registerTest('test_comparison_same_tab_two_components');
  createDom();
  window.localStorage.setItem('theme', JSON.stringify('light'));
  const mountedD = mount(createElement(FailureDApp));
  act(() => {
    mountedD.container.querySelector('[data-testid="panel-set-dark"]').click();
  });
  const headerD = mountedD.container.querySelector('[data-testid="header-theme"]').textContent;
  const panelD = mountedD.container.querySelector('[data-testid="panel-theme"]').textContent;
  mountedD.unmount();

  createDom();
  window.localStorage.setItem('theme', JSON.stringify('light'));
  const store = createThemeStore(window.localStorage, 'theme', 'light');
  const mountedS = mount(createElement(DesignSApp, { store }));
  act(() => {
    mountedS.container.querySelector('[data-testid="panel-set-dark"]').click();
  });
  const headerS = mountedS.container.querySelector('[data-testid="header-theme"]').textContent;
  const panelS = mountedS.container.querySelector('[data-testid="panel-theme"]').textContent;
  mountedS.unmount();

  assertEqual(headerD, 'light', '비교 같은탭D header light(모름)');
  assertEqual(panelD, 'dark', '비교 같은탭D panel dark');
  assertEqual(headerS, 'dark', '비교 같은탭S header dark');
  assertEqual(panelS, 'dark', '비교 같은탭S panel dark');
}

function test_comparison_quota_click() {
  registerTest('test_comparison_quota_click');
  createDom({ storageQuota: 20 });
  const nextValue = 'x'.repeat(30);
  const mountedE = mount(createElement(FailureETheme, { fallback: 'ok', nextValue }));
  const errors = [];
  const onError = (e) => {
    errors.push(e.error ? e.error.name : null);
    e.preventDefault();
  };
  window.addEventListener('error', onError);
  act(() => {
    mountedE.container.querySelector('[data-testid="save"]').click();
  });
  window.removeEventListener('error', onError);
  const screenE = mountedE.container.querySelector('[data-testid="theme"]').textContent;
  mountedE.unmount();

  createDom({ storageQuota: 20 });
  const store = createStorageStore(window.localStorage, 'theme', { fallback: 'ok' });
  const mountedS = mount(createElement(DesignSQuotaTheme, { store, nextValue }));
  act(() => {
    mountedS.container.querySelector('[data-testid="save"]').click();
  });
  const screenS = mountedS.container.querySelector('[data-testid="theme"]').textContent;
  const statusS = mountedS.container.querySelector('[data-testid="save-status"]').textContent;
  mountedS.unmount();

  assertEqual(screenE, 'ok', '비교 용량E 화면 유지 ok');
  assertEqual(errors[0], 'QuotaExceededError', '비교 용량E window error');
  assertEqual(screenS, nextValue, '비교 용량S 화면은 새 값 유지');
  assertEqual(statusS, 'QuotaExceededError', '비교 용량S 상태 노출');
}

function test_comparison_undefined_write_reread() {
  registerTest('test_comparison_undefined_write_reread');
  createDom();
  const loss = measureUndefinedRoundTrip(window.localStorage, 'u');
  assertEqual(loss.stored, 'undefined', '비교 undefined 직렬화 저장 문자열');
  assertEqual(loss.parseError, 'SyntaxError', '비교 undefined 직렬화 재읽기 실패');

  createDom();
  window.localStorage.setItem('theme', JSON.stringify('dark'));
  const store = createThemeStore(window.localStorage, 'theme', 'light');
  store.set(undefined);
  assertEqual(window.localStorage.getItem('theme'), null, '비교 설계S undefined는 removeItem');
  assertEqual(store.getSnapshot().value, 'light', '비교 설계S 재읽기 fallback');
}

function test_store_requires_storage_and_key() {
  registerTest('test_store_requires_storage_and_key');
  createDom();
  let err1 = null;
  let err2 = null;
  try {
    createStorageStore(null, 'k', { fallback: 1 });
  } catch (err) {
    err1 = err.name;
  }
  try {
    createStorageStore(window.localStorage, 1, { fallback: 1 });
  } catch (err) {
    err2 = err.name;
  }
  assertEqual(err1, 'TypeError', 'store storage 없으면 TypeError');
  assertEqual(err2, 'TypeError', 'store key가 문자열 아니면 TypeError');
}

function test_usePersistedState_functional_update() {
  registerTest('test_usePersistedState_functional_update');
  createDom();
  window.localStorage.setItem('theme', JSON.stringify('light'));
  const store = createThemeStore(window.localStorage, 'theme', 'light');
  function Probe() {
    const [value, setValue] = usePersistedState(store);
    return createElement(
      'div',
      null,
      createElement('span', { 'data-testid': 'theme' }, value),
      createElement(
        'button',
        {
          'data-testid': 'fn',
          onClick: () => setValue((v) => (v === 'light' ? 'dark' : 'light')),
        },
        'fn'
      )
    );
  }
  const { container, unmount } = mount(createElement(Probe));
  act(() => {
    container.querySelector('[data-testid="fn"]').click();
  });
  assertEqual(container.querySelector('[data-testid="theme"]').textContent, 'dark', '함수형 업데이트 dark');
  unmount();
}

function test_isolation_between_tests_clears_storage() {
  registerTest('test_isolation_between_tests_clears_storage');
  createDom();
  clearStorage();
  assertEqual(window.localStorage.getItem('theme'), null, '새 JSDOM/clear 후 theme 없음');
  window.localStorage.setItem('theme', '"dark"');
  createDom();
  assertEqual(window.localStorage.getItem('theme'), null, '새 JSDOM은 이전 저장과 격리');
}

const tests = [
  test_failureA_write_before_read_overwrites_storage,
  test_failureB_read_late_first_commit_flash,
  test_failureB_brief_default_write_observed_in_logs,
  test_failureC_corrupt_json_throws_and_empties_root,
  test_failureC_undefined_string_throws,
  test_failureD_same_tab_independent_state,
  test_failureD_last_writer_overwrites,
  test_failureE_quota_click_keeps_screen_and_reports_error,
  test_serialization_undefined_becomes_undefined_string,
  test_serialization_date_becomes_string,
  test_serialization_set_becomes_empty_object,
  test_serialization_map_becomes_empty_object,
  test_serialization_nan_becomes_null,
  test_same_window_storage_event_count_is_zero,
  test_quota_exceeded_does_not_store,
  test_designS_mount_uses_stored_dark_no_flash,
  test_designS_corrupt_json_uses_fallback_keeps_raw,
  test_designS_undefined_string_uses_fallback_keeps_raw,
  test_designS_same_tab_two_components_sync,
  test_designS_quota_keeps_screen_exposes_error,
  test_designS_undefined_set_removes_item,
  test_designS_cross_tab_storage_event,
  test_designS_storage_event_key_null_clear,
  test_designS_unsubscribe_ignores_later_storage_event,
  test_designS_ignores_other_key_storage_event,
  test_designS_other_key_event_does_not_drop_quota_memory,
  test_designS_getSnapshot_cache_same_raw,
  test_designS_set_rejects_unserializable_set,
  test_designS_custom_serialize_parse_set_as_array,
  test_designS_validate_failure_keeps_raw,
  test_designS_getServerSnapshot_returns_fallback,
  test_designS_toggle_persists,
  test_comparison_mount_stored_dark_screen_and_storage,
  test_comparison_first_commit_text,
  test_comparison_corrupt_mount,
  test_comparison_same_tab_two_components,
  test_comparison_quota_click,
  test_comparison_undefined_write_reread,
  test_store_requires_storage_and_key,
  test_usePersistedState_functional_update,
  test_isolation_between_tests_clears_storage,
];

for (const testFn of tests) {
  testFn();
}

stopConsoleErrorCapture();
const { results, failedTests, unexpectedConsoleErrors } = getTestResults();
const passCount = results.filter((line) => line.startsWith('PASS:')).length;
const failCount = failedTests + unexpectedConsoleErrors.length;
if (unexpectedConsoleErrors.length > 0) {
  console.error('Unexpected console.error count:', unexpectedConsoleErrors.length);
  for (const line of unexpectedConsoleErrors) {
    console.error('UNEXPECTED:', line);
  }
}
console.log(`PASS ${passCount} FAIL ${failCount}`);
if (failCount > 0) {
  process.exit(1);
}
