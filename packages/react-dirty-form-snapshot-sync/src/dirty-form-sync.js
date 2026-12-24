process.env.NODE_ENV = 'development';

import { createElement, useEffect, useRef, useState } from 'react';

/**
 * structuredClone으로 폼 스냅샷을 깊은 복사한다.
 */
export function cloneFormSnapshot(value) {
  return structuredClone(value);
}

/**
 * 키 순서를 정렬하고 undefined 키를 제거한 정규화 스냅샷을 만든다.
 * 배열은 순서를 유지하고, 객체는 키를 정렬한다. 원시값/null은 그대로 둔다.
 */
export function normalizeFormSnapshot(value) {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeFormSnapshot(item));
  }
  const normalized = {};
  const keys = Object.keys(value).sort();
  for (const key of keys) {
    const entry = value[key];
    if (entry === undefined) {
      continue;
    }
    normalized[key] = normalizeFormSnapshot(entry);
  }
  return normalized;
}

/**
 * 정규화 스냅샷 기준으로 깊은 구조 동등성을 비교한다 (키 순서 무관).
 */
export function areFormSnapshotsEqual(a, b) {
  return deepEqualNormalized(normalizeFormSnapshot(a), normalizeFormSnapshot(b));
}

function deepEqualNormalized(a, b) {
  if (Object.is(a, b)) {
    return true;
  }
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    for (let i = 0; i < a.length; i += 1) {
      if (!deepEqualNormalized(a[i], b[i])) {
        return false;
      }
    }
    return true;
  }
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) {
    return false;
  }
  for (const key of aKeys) {
    if (!Object.prototype.hasOwnProperty.call(b, key)) {
      return false;
    }
    if (!deepEqualNormalized(a[key], b[key])) {
      return false;
    }
  }
  return true;
}

function formShell(attrs, children) {
  return createElement(
    'form',
    {
      'data-testid': 'dirty-form',
      onSubmit: (event) => {
        event.preventDefault();
      },
      ...attrs,
    },
    children
  );
}

function statusChildren({ isDirty, isSaving = false, saveError = null, draft }) {
  return [
    createElement('span', { key: 'dirty', 'data-testid': 'is-dirty' }, String(isDirty)),
    createElement('span', { key: 'saving', 'data-testid': 'is-saving' }, String(isSaving)),
    createElement(
      'span',
      { key: 'error', 'data-testid': 'save-error' },
      saveError ? String(saveError.message || saveError) : ''
    ),
    createElement('span', { key: 'title', 'data-testid': 'draft-title' }, draft.title ?? ''),
    createElement('span', { key: 'bio', 'data-testid': 'draft-bio' }, draft.bio ?? ''),
    createElement(
      'span',
      { key: 'tags', 'data-testid': 'draft-tags' },
      Array.isArray(draft.tags) ? draft.tags.join(',') : ''
    ),
    createElement(
      'span',
      { key: 'email', 'data-testid': 'draft-email' },
      String(Boolean(draft.notifications && draft.notifications.email))
    ),
  ];
}

/**
 * 실패 1: 변경 핸들러에서 isDirty를 true로만 올린다.
 * 필드를 초기값으로 되돌려도 isDirty === true가 남는다.
 */
export function BooleanFlagDirtyForm({ initialValues }) {
  const [draft, setDraft] = useState(() => cloneFormSnapshot(initialValues));
  const [isDirty, setIsDirty] = useState(false);
  return formShell(
    {
      'data-design': 'boolean-flag',
      'data-dirty': String(isDirty),
    },
    [
      ...statusChildren({ isDirty, draft }),
      createElement('input', {
        key: 'title-input',
        'data-testid': 'title-input',
        value: draft.title,
        onChange: (event) => {
          setDraft({ ...draft, title: event.target.value });
          setIsDirty(true);
        },
      }),
      createElement('button', {
        key: 'revert-title',
        type: 'button',
        'data-testid': 'revert-title',
        onClick: () => {
          setDraft({ ...draft, title: initialValues.title });
          setIsDirty(true);
        },
      }),
    ]
  );
}

/**
 * 실패 2: initialValues 참조를 ref에 그대로 두고 nested 필드를 제자리 변경한다.
 * baseline이 오염되어 편집 후에도 isDirty가 false로 보인다.
 */
export function MutableSnapshotRefForm({ initialValues }) {
  const baselineRef = useRef(initialValues);
  const [draft, setDraft] = useState(() => initialValues);
  const [tick, setTick] = useState(0);
  const isDirty = !areFormSnapshotsEqual(draft, baselineRef.current);
  return formShell(
    {
      'data-design': 'mutable-ref',
      'data-dirty': String(isDirty),
      'data-tick': String(tick),
    },
    [
      ...statusChildren({ isDirty, draft }),
      createElement('button', {
        key: 'mutate-email',
        type: 'button',
        'data-testid': 'mutate-email',
        onClick: () => {
          draft.notifications.email = !draft.notifications.email;
          setTick((value) => value + 1);
          setDraft(draft);
        },
      }),
      createElement('button', {
        key: 'mutate-tags',
        type: 'button',
        'data-testid': 'mutate-tags',
        onClick: () => {
          draft.tags.push(`tag-${draft.tags.length + 1}`);
          setTick((value) => value + 1);
          setDraft(draft);
        },
      }),
    ]
  );
}

/**
 * 실패 3: initialValues가 바뀔 때마다 useEffect로 draft/baseline을 덮어쓴다.
 * 같은 recordId라도 부모가 새 inline 객체를 넘기면 미저장 편집이 사라진다.
 */
export function PropOverwriteDirtyForm({ initialValues, recordId }) {
  const [baseline, setBaseline] = useState(() => cloneFormSnapshot(initialValues));
  const [draft, setDraft] = useState(() => cloneFormSnapshot(initialValues));
  useEffect(() => {
    setBaseline(cloneFormSnapshot(initialValues));
    setDraft(cloneFormSnapshot(initialValues));
  }, [initialValues]);
  const isDirty = !areFormSnapshotsEqual(draft, baseline);
  return formShell(
    {
      'data-design': 'prop-overwrite',
      'data-dirty': String(isDirty),
      'data-record-id': String(recordId),
    },
    [
      ...statusChildren({ isDirty, draft }),
      createElement('input', {
        key: 'title-input',
        'data-testid': 'title-input',
        value: draft.title,
        onChange: (event) => {
          setDraft({ ...draft, title: event.target.value });
        },
      }),
    ]
  );
}

/**
 * 실패 4: JSON.stringify로 dirty를 판정하고, 비동기 저장 완료 시 최신 draft로 baseline을 덮는다.
 * 키 순서·undefined 키에서 오탐하고, 저장 중 추가 편집을 clean으로 처리한다.
 */
export function NaiveJsonStringifyDirtyForm({ initialValues, onSave }) {
  const [baseline, setBaseline] = useState(() => cloneFormSnapshot(initialValues));
  const [draft, setDraft] = useState(() => cloneFormSnapshot(initialValues));
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const isDirty = JSON.stringify(draft) !== JSON.stringify(baseline);
  return formShell(
    {
      'data-design': 'naive-json',
      'data-dirty': String(isDirty),
      'data-saving': String(isSaving),
    },
    [
      ...statusChildren({ isDirty, isSaving, saveError, draft }),
      createElement('input', {
        key: 'title-input',
        'data-testid': 'title-input',
        value: draft.title,
        onChange: (event) => {
          setDraft({ ...draft, title: event.target.value });
        },
      }),
      createElement('button', {
        key: 'save',
        type: 'button',
        'data-testid': 'save-button',
        onClick: async () => {
          setIsSaving(true);
          setSaveError(null);
          try {
            await onSave(draftRef.current);
            // 버그: 제출 시점 스냅샷이 아니라 완료 시점의 최신 draft로 baseline을 덮어
            // 저장 중 추가 편집까지 clean으로 처리한다.
            setBaseline(draftRef.current);
          } catch (error) {
            setSaveError(error);
          } finally {
            setIsSaving(false);
          }
        },
      }),
    ]
  );
}

/**
 * 성공: recordId(또는 serverVersion) 변경 시에만 baseline/draft를 재초기화한다.
 * dirty는 정규화 스냅샷 동등성으로 파생하고, 비동기 저장은 submittedSnapshot만 baseline에 반영한다.
 * dirty일 때만 beforeunload 리스너를 등록하고 clean/언마운트 때 제거한다.
 */
export function SafeDirtyFormSync({
  initialValues,
  recordId,
  serverVersion,
  onSave,
}) {
  const [baseline, setBaseline] = useState(() => cloneFormSnapshot(initialValues));
  const [draft, setDraft] = useState(() => cloneFormSnapshot(initialValues));
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const syncKeyRef = useRef({ recordId, serverVersion });
  const isDirty = !areFormSnapshotsEqual(draft, baseline);

  useEffect(() => {
    const previous = syncKeyRef.current;
    const recordChanged = previous.recordId !== recordId;
    const versionChanged =
      serverVersion !== undefined && previous.serverVersion !== serverVersion;
    if (!recordChanged && !versionChanged) {
      return;
    }
    syncKeyRef.current = { recordId, serverVersion };
    const next = cloneFormSnapshot(initialValues);
    setBaseline(next);
    setDraft(cloneFormSnapshot(next));
    setSaveError(null);
  }, [recordId, serverVersion, initialValues]);

  useEffect(() => {
    if (!isDirty) {
      return undefined;
    }
    function handleBeforeUnload(event) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isDirty]);

  function updateTitle(value) {
    setDraft((current) => ({ ...current, title: value }));
  }

  function updateBio(value) {
    setDraft((current) => ({ ...current, bio: value }));
  }

  function updateEmail(value) {
    setDraft((current) => ({
      ...current,
      notifications: { ...current.notifications, email: value },
    }));
  }

  function addTag(tag) {
    setDraft((current) => ({
      ...current,
      tags: [...current.tags, tag],
    }));
  }

  function removeTag(tag) {
    setDraft((current) => ({
      ...current,
      tags: current.tags.filter((entry) => entry !== tag),
    }));
  }

  function reset() {
    setDraft(cloneFormSnapshot(baseline));
    setSaveError(null);
  }

  async function save() {
    if (isSaving) {
      return;
    }
    const submittedSnapshot = cloneFormSnapshot(draft);
    setIsSaving(true);
    setSaveError(null);
    try {
      await onSave(submittedSnapshot);
      setBaseline(submittedSnapshot);
    } catch (error) {
      setSaveError(error);
    } finally {
      setIsSaving(false);
    }
  }

  return formShell(
    {
      'data-design': 'safe',
      'data-dirty': String(isDirty),
      'data-saving': String(isSaving),
      'data-record-id': String(recordId),
      'data-server-version': serverVersion === undefined ? '' : String(serverVersion),
    },
    [
      ...statusChildren({ isDirty, isSaving, saveError, draft }),
      createElement('input', {
        key: 'title-input',
        'data-testid': 'title-input',
        value: draft.title,
        onChange: (event) => {
          updateTitle(event.target.value);
        },
      }),
      createElement('textarea', {
        key: 'bio-input',
        'data-testid': 'bio-input',
        value: draft.bio,
        onChange: (event) => {
          updateBio(event.target.value);
        },
      }),
      createElement('input', {
        key: 'email-input',
        type: 'checkbox',
        'data-testid': 'email-input',
        checked: Boolean(draft.notifications && draft.notifications.email),
        onChange: (event) => {
          updateEmail(event.target.checked);
        },
      }),
      createElement('button', {
        key: 'add-tag',
        type: 'button',
        'data-testid': 'add-tag',
        onClick: () => {
          addTag(`tag-${draft.tags.length + 1}`);
        },
      }),
      createElement('button', {
        key: 'remove-tag',
        type: 'button',
        'data-testid': 'remove-tag',
        onClick: () => {
          if (draft.tags.length > 0) {
            removeTag(draft.tags[draft.tags.length - 1]);
          }
        },
      }),
      createElement('button', {
        key: 'reset',
        type: 'button',
        'data-testid': 'reset-button',
        onClick: () => {
          reset();
        },
      }),
      createElement('button', {
        key: 'save',
        type: 'button',
        'data-testid': 'save-button',
        onClick: () => {
          void save();
        },
      }),
    ]
  );
}
