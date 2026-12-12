process.env.NODE_ENV = 'development';

import { createElement, act } from 'react';
import { createRoot } from 'react-dom/client';
import { createDom, dispatchStorageEvent } from './test-helpers.js';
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
} from './serialization-loss.js';
import { createStorageStore } from './storage-store.js';
import {
  createThemeStore,
  DesignSTheme,
  DesignSApp,
  DesignSQuotaTheme,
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

console.log('=== React localStorage 영속 상태 훅 실패 지점·설계 비교 ===');
console.log('');

console.log('## 시나리오: 저장값 dark로 마운트 후 화면/저장값');
{
  createDom();
  window.localStorage.setItem('theme', JSON.stringify('dark'));
  const logsA = [];
  const a = mount(createElement(FailureATheme, { logs: logsA }));
  console.log(`| A | 화면=${a.container.querySelector('[data-testid="theme"]').textContent} 저장=${window.localStorage.getItem('theme')} 로그=${JSON.stringify(logsA)} |`);
  a.unmount();

  createDom();
  window.localStorage.setItem('theme', JSON.stringify('dark'));
  const logsB = [];
  const commitB = [];
  const b = mount(createElement(FailureBTheme, { logs: logsB, commitLog: commitB }));
  console.log(`| B | 화면=${b.container.querySelector('[data-testid="theme"]').textContent} 저장=${window.localStorage.getItem('theme')} 첫커밋=${commitB[0]} 로그=${JSON.stringify(logsB)} |`);
  b.unmount();

  createDom();
  window.localStorage.setItem('theme', JSON.stringify('dark'));
  const store = createThemeStore(window.localStorage, 'theme', 'light');
  const commitS = [];
  const s = mount(createElement(DesignSTheme, { store, commitLog: commitS }));
  console.log(`| S | 화면=${s.container.querySelector('[data-testid="theme"]').textContent} 저장=${window.localStorage.getItem('theme')} 첫커밋=${commitS[0]} |`);
  s.unmount();
}
console.log('');

console.log('## 시나리오: 손상 값 "{bad" 마운트');
{
  createDom();
  window.localStorage.setItem('theme', '{bad');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  let errName = null;
  try {
    act(() => {
      root.render(createElement(FailureCTheme));
    });
  } catch (err) {
    errName = err.name;
  }
  console.log(`| C | 예외=${errName} innerHTML=${JSON.stringify(container.innerHTML)} |`);
  act(() => root.unmount());
  document.body.removeChild(container);

  createDom();
  window.localStorage.setItem('theme', '{bad');
  const store = createThemeStore(window.localStorage, 'theme', 'light');
  const s = mount(createElement(DesignSTheme, { store }));
  console.log(`| S | 화면=${s.container.querySelector('[data-testid="theme"]').textContent} 원문=${window.localStorage.getItem('theme')} statusError=${s.container.querySelector('[data-testid="status-error"]').textContent} |`);
  s.unmount();
}
console.log('');

console.log('## 시나리오: 같은 탭 두 컴포넌트 (panel이 dark로 변경)');
{
  createDom();
  window.localStorage.setItem('theme', JSON.stringify('light'));
  const d = mount(createElement(FailureDApp));
  act(() => {
    d.container.querySelector('[data-testid="panel-set-dark"]').click();
  });
  console.log(`| D | header=${d.container.querySelector('[data-testid="header-theme"]').textContent} panel=${d.container.querySelector('[data-testid="panel-theme"]').textContent} |`);
  d.unmount();

  createDom();
  window.localStorage.setItem('theme', JSON.stringify('light'));
  const store = createThemeStore(window.localStorage, 'theme', 'light');
  const s = mount(createElement(DesignSApp, { store }));
  act(() => {
    s.container.querySelector('[data-testid="panel-set-dark"]').click();
  });
  console.log(`| S | header=${s.container.querySelector('[data-testid="header-theme"]').textContent} panel=${s.container.querySelector('[data-testid="panel-theme"]').textContent} |`);
  s.unmount();
}
console.log('');

console.log('## 시나리오: 용량 초과 클릭');
{
  createDom({ storageQuota: 20 });
  const nextValue = 'x'.repeat(30);
  const e = mount(createElement(FailureETheme, { fallback: 'ok', nextValue }));
  const errors = [];
  const onError = (event) => {
    errors.push(event.error ? event.error.name : null);
    event.preventDefault();
  };
  window.addEventListener('error', onError);
  act(() => {
    e.container.querySelector('[data-testid="save"]').click();
  });
  window.removeEventListener('error', onError);
  console.log(`| E | 화면=${e.container.querySelector('[data-testid="theme"]').textContent} windowError=${errors[0] || 'none'} |`);
  e.unmount();

  createDom({ storageQuota: 20 });
  const store = createStorageStore(window.localStorage, 'theme', { fallback: 'ok' });
  const s = mount(createElement(DesignSQuotaTheme, { store, nextValue }));
  act(() => {
    s.container.querySelector('[data-testid="save"]').click();
  });
  console.log(`| S | 화면길이=${s.container.querySelector('[data-testid="theme"]').textContent.length} status=${s.container.querySelector('[data-testid="save-status"]').textContent} |`);
  s.unmount();
}
console.log('');

console.log('## 시나리오: undefined/Date/Set 직렬화 손실');
{
  createDom();
  const u = measureUndefinedRoundTrip(window.localStorage);
  const d = measureDateRoundTrip(window.localStorage);
  const s = measureSetRoundTrip(window.localStorage);
  console.log(`| undefined | stored=${u.stored} parseError=${u.parseError} |`);
  console.log(`| Date | stored=${d.stored} parsedType=${d.parsedType} |`);
  console.log(`| Set | stored=${s.stored} parsed=${JSON.stringify(s.parsed)} |`);
}
console.log('');

console.log('## 시나리오: 설계S cross-tab storage 이벤트와 undefined removeItem');
{
  createDom();
  window.localStorage.setItem('theme', JSON.stringify('light'));
  const store = createThemeStore(window.localStorage, 'theme', 'light');
  const mounted = mount(createElement(DesignSTheme, { store }));
  window.localStorage.setItem('theme', JSON.stringify('dark'));
  act(() => {
    dispatchStorageEvent({
      key: 'theme',
      newValue: JSON.stringify('dark'),
      storageArea: window.localStorage,
    });
  });
  console.log(`| storage event | 화면=${mounted.container.querySelector('[data-testid="theme"]').textContent} |`);
  act(() => {
    mounted.container.querySelector('[data-testid="clear-undefined"]').click();
  });
  console.log(`| undefined set | 저장=${window.localStorage.getItem('theme')} 화면=${mounted.container.querySelector('[data-testid="theme"]').textContent} |`);
  mounted.unmount();
}
console.log('');
console.log('=== 비교 완료 ===');
