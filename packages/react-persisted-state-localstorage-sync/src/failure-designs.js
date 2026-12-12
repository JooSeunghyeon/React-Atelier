import React, { useEffect, useLayoutEffect, useState } from 'react';

/**
 * 실패 A: 쓰기 effect를 읽기 effect보다 먼저 선언.
 * 마운트 시 기본값이 저장값을 덮어쓴다.
 */
export function useFailureAWriteBeforeRead(key, fallback, logs) {
  const [value, setValue] = useState(fallback);
  logs.push('render ' + value);
  useEffect(() => {
    window.localStorage.setItem(key, JSON.stringify(value));
    logs.push('write ' + value);
  }, [key, value, logs]);
  useEffect(() => {
    const raw = window.localStorage.getItem(key);
    logs.push('read ' + raw);
    if (raw !== null) {
      setValue(JSON.parse(raw));
    }
  }, [key, logs]);
  return [value, setValue];
}

export function FailureATheme({ storageKey = 'theme', fallback = 'light', logs }) {
  const logSink = logs || [];
  const [value, setValue] = useFailureAWriteBeforeRead(storageKey, fallback, logSink);
  return React.createElement(
    'div',
    null,
    React.createElement('span', { 'data-testid': 'theme' }, value),
    React.createElement(
      'button',
      {
        'data-testid': 'toggle',
        onClick: () => setValue((prev) => (prev === 'light' ? 'dark' : 'light')),
      },
      'toggle'
    )
  );
}

/**
 * 실패 B: 읽기 effect가 먼저지만 여전히 늦게 읽는다.
 * 첫 커밋은 기본값(깜빡임), 저장소에 기본값이 잠깐 쓰인다.
 * 커밋마다 DOM 텍스트는 useLayoutEffect로 기록한다.
 */
export function useFailureBReadLate(key, fallback, logs, commitLog) {
  const [value, setValue] = useState(fallback);
  logs.push('render ' + value);
  useLayoutEffect(() => {
    const node = document.querySelector('[data-testid="theme"]');
    if (node && commitLog) {
      commitLog.push(node.textContent);
    }
  });
  useEffect(() => {
    const raw = window.localStorage.getItem(key);
    logs.push('read ' + raw);
    if (raw !== null) {
      setValue(JSON.parse(raw));
    }
  }, [key, logs]);
  useEffect(() => {
    window.localStorage.setItem(key, JSON.stringify(value));
    logs.push('write ' + value);
  }, [key, value, logs]);
  return [value, setValue];
}

export function FailureBTheme({ storageKey = 'theme', fallback = 'light', logs, commitLog }) {
  const logSink = logs || [];
  const [value, setValue] = useFailureBReadLate(storageKey, fallback, logSink, commitLog);
  return React.createElement(
    'div',
    null,
    React.createElement('span', { 'data-testid': 'theme' }, value),
    React.createElement(
      'button',
      {
        'data-testid': 'toggle',
        onClick: () => setValue((prev) => (prev === 'light' ? 'dark' : 'light')),
      },
      'toggle'
    )
  );
}

/**
 * 실패 C: lazy 초기화에서 검사 없는 JSON.parse.
 * 손상 문자열이면 렌더가 던져 루트가 비다.
 */
export function useFailureCUnsafeParse(key, fallback) {
  const [value, setValue] = useState(() => {
    const raw = window.localStorage.getItem(key);
    if (raw === null) {
      return fallback;
    }
    return JSON.parse(raw);
  });
  useEffect(() => {
    window.localStorage.setItem(key, JSON.stringify(value));
  }, [key, value]);
  return [value, setValue];
}

export function FailureCTheme({ storageKey = 'theme', fallback = 'light' }) {
  const [value] = useFailureCUnsafeParse(storageKey, fallback);
  return React.createElement('div', null,
    React.createElement('span', { 'data-testid': 'theme' }, String(value))
  );
}

/**
 * 실패 D: 컴포넌트마다 독립 useState + 쓰기.
 * 같은 키를 쓰는 두 컴포넌트가 같은 탭에서 서로 갱신을 모른다.
 */
export function useFailureDIndependent(key, fallback) {
  const [value, setValue] = useState(() => {
    const raw = window.localStorage.getItem(key);
    if (raw === null) {
      return fallback;
    }
    try {
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  });
  useEffect(() => {
    window.localStorage.setItem(key, JSON.stringify(value));
  }, [key, value]);
  return [value, setValue];
}

export function FailureDHeader({ storageKey = 'theme' }) {
  const [value, setValue] = useFailureDIndependent(storageKey, 'light');
  return React.createElement(
    'div',
    { 'data-testid': 'header' },
    React.createElement('span', { 'data-testid': 'header-theme' }, value),
    React.createElement(
      'button',
      {
        'data-testid': 'header-toggle',
        onClick: () => setValue((prev) => (prev === 'light' ? 'dark' : 'light')),
      },
      'header-toggle'
    )
  );
}

export function FailureDPanel({ storageKey = 'theme' }) {
  const [value, setValue] = useFailureDIndependent(storageKey, 'light');
  return React.createElement(
    'div',
    { 'data-testid': 'panel' },
    React.createElement('span', { 'data-testid': 'panel-theme' }, value),
    React.createElement(
      'button',
      {
        'data-testid': 'panel-set-dark',
        onClick: () => setValue('dark'),
      },
      'panel-dark'
    ),
    React.createElement(
      'button',
      {
        'data-testid': 'panel-set-light',
        onClick: () => setValue('light'),
      },
      'panel-light'
    )
  );
}

export function FailureDApp({ storageKey = 'theme' }) {
  return React.createElement(
    'div',
    null,
    React.createElement(FailureDHeader, { storageKey }),
    React.createElement(FailureDPanel, { storageKey })
  );
}

/**
 * 실패 E: setItem을 setState 앞에서 호출하고 예외를 처리하지 않음.
 * 용량 초과 시 클릭 핸들러가 던지고 화면 상태가 바뀌지 않는다.
 */
export function useFailureESetItemBeforeState(key, fallback) {
  const [value, setValue] = useState(fallback);
  const save = (next) => {
    window.localStorage.setItem(key, JSON.stringify(next));
    setValue(next);
  };
  return [value, save];
}

export function FailureETheme({ storageKey = 'theme', fallback = 'ok', nextValue }) {
  const [value, save] = useFailureESetItemBeforeState(storageKey, fallback);
  return React.createElement(
    'div',
    null,
    React.createElement('span', { 'data-testid': 'theme' }, value),
    React.createElement(
      'button',
      {
        'data-testid': 'save',
        onClick: () => save(nextValue),
      },
      'save'
    )
  );
}
