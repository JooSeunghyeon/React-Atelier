import React, { useEffect, useState } from 'react';
/**
 * 실패 A: URL을 useState 초기값으로만 읽기.
 * pushState + setState 후 뒤로 가면 주소는 바뀌고 화면은 남는다.
 */
export function useFailureAUrlAsInitialStateOnly() {
  const [q, setQ] = useState(() => new URLSearchParams(window.location.search).get('q'));
  return [q, setQ];
}

export function FailureAList() {
  const [q, setQ] = useFailureAUrlAsInitialStateOnly();
  return React.createElement(
    'div',
    null,
    React.createElement('span', { 'data-testid': 'q' }, q ?? ''),
    React.createElement(
      'button',
      {
        'data-testid': 'set-world',
        onClick: () => {
          window.history.pushState({}, '', '/list?q=world');
          setQ('world');
        },
      },
      'set-world'
    )
  );
}

/**
 * 실패 B: 컴포넌트마다 독립 state로 URL을 복사.
 * Writer가 pushState로 바꿔도 Reader 화면은 그대로다.
 * pushState는 popstate를 내지 않는다.
 */
export function useFailureBIndependentCopy() {
  const [q, setQ] = useState(() => new URLSearchParams(window.location.search).get('q'));
  return [q, setQ];
}

export function FailureBWriter() {
  const [q, setQ] = useFailureBIndependentCopy();
  return React.createElement(
    'div',
    { 'data-testid': 'writer' },
    React.createElement('span', { 'data-testid': 'writer-q' }, q ?? ''),
    React.createElement(
      'button',
      {
        'data-testid': 'write-other',
        onClick: () => {
          window.history.pushState({}, '', '/list?q=other');
          setQ('other');
        },
      },
      'write-other'
    )
  );
}

export function FailureBReader() {
  const [q] = useFailureBIndependentCopy();
  return React.createElement('span', { 'data-testid': 'reader-q' }, q ?? '');
}

export function FailureBApp() {
  return React.createElement(
    'div',
    null,
    React.createElement(FailureBWriter),
    React.createElement(FailureBReader)
  );
}

/**
 * 실패 C: state를 effect로 URL에 쓰기.
 * 마운트 effect가 공유 URL을 초기 state로 덮고,
 * StrictMode에서는 pushState가 두 번 불려 history가 늘어난다.
 * 뒤로 가기 뒤 화면은 주소를 따라가지 않는다.
 */
export function useFailureCWriteEffect(initialQ = 'default') {
  const [q, setQ] = useState(initialQ);
  useEffect(() => {
    window.history.replaceState({}, '', '/list?q=' + q);
  }, [q]);
  return [q, setQ];
}

export function FailureCOverwriteShared() {
  const [q] = useFailureCWriteEffect('default');
  return React.createElement('span', { 'data-testid': 'q' }, q);
}

export function useFailureCPushOnChange() {
  const [q, setQ] = useState(() => {
    return new URLSearchParams(window.location.search).get('q') || 'default';
  });
  useEffect(() => {
    window.history.pushState({}, '', '/list?q=' + q);
  }, [q]);
  return [q, setQ];
}

export function FailureCPushOnChangeList() {
  const [q, setQ] = useFailureCPushOnChange();
  return React.createElement(
    'div',
    null,
    React.createElement('span', { 'data-testid': 'q' }, q),
    React.createElement(
      'button',
      {
        'data-testid': 'set-world',
        onClick: () => setQ('world'),
      },
      'set-world'
    )
  );
}

export function FailureCStrictModePush({ onPush }) {
  const [q] = useState('x');
  useEffect(() => {
    if (typeof onPush === 'function') {
      onPush();
    }
    window.history.pushState({}, '', '/list?q=' + q + '&n=' + Math.random());
  }, [q, onPush]);
  return React.createElement('span', { 'data-testid': 'q' }, q);
}

/**
 * StrictMode 이중 호출은 createRoot의 직접 자식으로 StrictMode를 둘 때 관측된다.
 * 테스트에서 StrictMode로 FailureCStrictModePush를 감싼다.
 */

/**
 * 실패 D: Number(params.get('page'))와 get('tag') 파싱.
 */
export function parsePageWithNumber(params) {
  return Number(params.get('page'));
}

export function parseTagsWithGet(params) {
  return params.get('tag');
}

export function FailureDPageDisplay({ search }) {
  const params = new URLSearchParams(search);
  const page = parsePageWithNumber(params);
  return React.createElement('span', { 'data-testid': 'page' }, String(page));
}

export function FailureDTagDisplay({ search }) {
  const params = new URLSearchParams(search);
  const tag = parseTagsWithGet(params);
  return React.createElement('span', { 'data-testid': 'tag' }, tag ?? '');
}

/**
 * 선택: 입력마다 pushState vs replaceState history.length 비교.
 */
export function FailureEPushEveryKeystroke() {
  const [q, setQ] = useState(() => new URLSearchParams(window.location.search).get('q') || '');
  return React.createElement(
    'div',
    null,
    React.createElement('input', {
      'data-testid': 'q-input',
      value: q,
      onChange: (event) => {
        const next = event.target.value;
        setQ(next);
        window.history.pushState({}, '', '/list?q=' + encodeURIComponent(next));
      },
    }),
    React.createElement('span', { 'data-testid': 'q' }, q)
  );
}

export function FailureEReplaceEveryKeystroke() {
  const [q, setQ] = useState(() => new URLSearchParams(window.location.search).get('q') || '');
  return React.createElement(
    'div',
    null,
    React.createElement('input', {
      'data-testid': 'q-input',
      value: q,
      onChange: (event) => {
        const next = event.target.value;
        setQ(next);
        window.history.replaceState({}, '', '/list?q=' + encodeURIComponent(next));
      },
    }),
    React.createElement('span', { 'data-testid': 'q' }, q)
  );
}
