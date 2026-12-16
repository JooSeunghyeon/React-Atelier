import React from 'react';
import { createSearchParamsStore } from './search-params-store.js';
import { useSearchParams } from './use-search-params.js';
import { readPage, readTags } from './parse-helpers.js';

export function createListSearchStore(win) {
  return createSearchParamsStore(win);
}

export function DesignSList({ store }) {
  const { params, push, replace } = useSearchParams(store);
  const q = params.get('q') || '';
  const page = readPage(params, { fallback: 1 });
  const tags = readTags(params);
  return React.createElement(
    'div',
    null,
    React.createElement('span', { 'data-testid': 'q' }, q),
    React.createElement('span', { 'data-testid': 'page' }, String(page)),
    React.createElement('span', { 'data-testid': 'tags' }, tags.join('|')),
    React.createElement(
      'button',
      {
        'data-testid': 'set-world',
        onClick: () => {
          push((next) => {
            next.set('q', 'world');
          });
        },
      },
      'set-world'
    ),
    React.createElement(
      'button',
      {
        'data-testid': 'set-page-3',
        onClick: () => {
          push((next) => {
            next.set('page', '3');
          });
        },
      },
      'set-page-3'
    ),
    React.createElement(
      'button',
      {
        'data-testid': 'add-tag-c',
        onClick: () => {
          push((next) => {
            next.append('tag', 'c');
          });
        },
      },
      'add-tag-c'
    ),
    React.createElement(
      'button',
      {
        'data-testid': 'replace-q-draft',
        onClick: () => {
          replace((next) => {
            next.set('q', 'draft');
          });
        },
      },
      'replace-q-draft'
    ),
    React.createElement('input', {
      'data-testid': 'q-input',
      value: q,
      onChange: (event) => {
        const value = event.target.value;
        replace((next) => {
          next.set('q', value);
        });
      },
    })
  );
}

export function DesignSReader({ store }) {
  const { params } = useSearchParams(store);
  const q = params.get('q') || '';
  return React.createElement('span', { 'data-testid': 'reader-q' }, q);
}

export function DesignSWriter({ store }) {
  const { params, push } = useSearchParams(store);
  const q = params.get('q') || '';
  return React.createElement(
    'div',
    { 'data-testid': 'writer' },
    React.createElement('span', { 'data-testid': 'writer-q' }, q),
    React.createElement(
      'button',
      {
        'data-testid': 'write-other',
        onClick: () => {
          push((next) => {
            next.set('q', 'other');
          });
        },
      },
      'write-other'
    )
  );
}

export function DesignSApp({ store }) {
  return React.createElement(
    'div',
    null,
    React.createElement(DesignSWriter, { store }),
    React.createElement(DesignSReader, { store })
  );
}
