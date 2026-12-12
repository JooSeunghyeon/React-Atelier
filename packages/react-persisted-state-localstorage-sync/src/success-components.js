import React, { useLayoutEffect, useMemo } from 'react';
import { createStorageStore } from './storage-store.js';
import { usePersistedState } from './use-persisted-state.js';

export function createThemeStore(storage, key = 'theme', fallback = 'light') {
  return createStorageStore(storage, key, {
    fallback,
    validate: (value) => value === 'light' || value === 'dark',
  });
}

export function DesignSTheme({ store, commitLog }) {
  const [value, setValue, status] = usePersistedState(store);
  useLayoutEffect(() => {
    const node = document.querySelector('[data-testid="theme"]');
    if (node && commitLog) {
      commitLog.push(node.textContent);
    }
  });
  return React.createElement(
    'div',
    null,
    React.createElement('span', { 'data-testid': 'theme' }, value),
    React.createElement('span', { 'data-testid': 'status-ok' }, String(status.ok)),
    React.createElement('span', { 'data-testid': 'status-error' }, status.error || ''),
    React.createElement(
      'button',
      {
        'data-testid': 'toggle',
        onClick: () => setValue((prev) => (prev === 'light' ? 'dark' : 'light')),
      },
      'toggle'
    ),
    React.createElement(
      'button',
      {
        'data-testid': 'set-dark',
        onClick: () => setValue('dark'),
      },
      'dark'
    ),
    React.createElement(
      'button',
      {
        'data-testid': 'set-light',
        onClick: () => setValue('light'),
      },
      'light'
    ),
    React.createElement(
      'button',
      {
        'data-testid': 'clear-undefined',
        onClick: () => setValue(undefined),
      },
      'clear'
    )
  );
}

export function DesignSHeader({ store }) {
  const [value, setValue] = usePersistedState(store);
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

export function DesignSPanel({ store }) {
  const [value, setValue, status] = usePersistedState(store);
  return React.createElement(
    'div',
    { 'data-testid': 'panel' },
    React.createElement('span', { 'data-testid': 'panel-theme' }, value),
    React.createElement('span', { 'data-testid': 'panel-status' }, status.ok ? 'ok' : status.error || 'fail'),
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

export function DesignSApp({ store }) {
  return React.createElement(
    'div',
    null,
    React.createElement(DesignSHeader, { store }),
    React.createElement(DesignSPanel, { store })
  );
}

export function DesignSQuotaTheme({ store, nextValue }) {
  const [value, setValue, status] = usePersistedState(store);
  return React.createElement(
    'div',
    null,
    React.createElement('span', { 'data-testid': 'theme' }, value),
    React.createElement('span', { 'data-testid': 'save-status' }, status.ok ? 'ok' : status.error || 'fail'),
    React.createElement(
      'button',
      {
        'data-testid': 'save',
        onClick: () => setValue(nextValue),
      },
      'save'
    )
  );
}

export function useMemoThemeStore(storage, key, fallback) {
  return useMemo(() => createThemeStore(storage, key, fallback), [storage, key, fallback]);
}
