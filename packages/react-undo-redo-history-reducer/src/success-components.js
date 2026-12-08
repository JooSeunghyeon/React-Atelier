import React from 'react';
import { useHistory } from './history-reducer.js';

let componentRenderCount = 0;
let childRenderCount = 0;
const effectExecutions = [];

export function resetRenderCounters() {
  componentRenderCount = 0;
  childRenderCount = 0;
  effectExecutions.length = 0;
}

export function getRenderCounters() {
  return {
    componentRenderCount,
    childRenderCount,
    effectExecutionCount: effectExecutions.length,
  };
}

function ChildComponent() {
  childRenderCount++;
  return React.createElement('div', { 'data-testid': 'child' }, 'child');
}

export function MemoEditorWithHistory({ initialDoc, limit = 50 }) {
  const { state, canUndo, canRedo, dispatch, past } = useHistory(initialDoc, { limit });

  const handleTitleChange = (e) => {
    dispatch({ type: 'edit', patch: { title: e.target.value }, group: 'title' });
  };

  const handleBodyChange = (e) => {
    dispatch({ type: 'edit', patch: { body: e.target.value }, group: 'body' });
  };

  const handleAddTag = (tag) => {
    const newTags = [...(state.tags || []), tag];
    dispatch({ type: 'edit', patch: { tags: newTags } });
  };

  const handleUndo = () => {
    dispatch({ type: 'undo' });
  };

  const handleRedo = () => {
    dispatch({ type: 'redo' });
  };

  const handleCommit = () => {
    dispatch({ type: 'commit' });
  };

  return React.createElement('div', null,
    React.createElement('input', {
      'data-testid': 'title-input',
      value: state.title || '',
      onChange: handleTitleChange,
      onBlur: handleCommit
    }),
    React.createElement('textarea', {
      'data-testid': 'body-textarea',
      value: state.body || '',
      onChange: handleBodyChange,
      onBlur: handleCommit
    }),
    React.createElement('button', {
      'data-testid': 'add-tag',
      onClick: () => handleAddTag('tag1')
    }, 'Add Tag'),
    React.createElement('button', {
      'data-testid': 'undo',
      disabled: !canUndo,
      onClick: handleUndo
    }, 'Undo'),
    React.createElement('button', {
      'data-testid': 'redo',
      disabled: !canRedo,
      onClick: handleRedo
    }, 'Redo'),
    React.createElement('div', { 'data-testid': 'title' }, state.title || ''),
    React.createElement('div', { 'data-testid': 'body' }, state.body || ''),
    React.createElement('div', { 'data-testid': 'tags' }, (state.tags || []).join(',')),
    React.createElement('div', { 'data-testid': 'past-length' }, past.length)
  );
}

export function SimpleHistoryComponent({ initialDoc, exposeDispatch }) {
  componentRenderCount++;
  
  const { state, canUndo, canRedo, dispatch, past, future } = useHistory(initialDoc, { limit: 50 });

  React.useEffect(() => {
    effectExecutions.push(Date.now());
  });
  
  if (exposeDispatch) {
    exposeDispatch(dispatch);
  }

  return React.createElement('div', null,
    React.createElement('input', {
      'data-testid': 'title-input',
      value: state.title || '',
      onChange: (e) => dispatch({ type: 'edit', patch: { title: e.target.value } })
    }),
    React.createElement('button', {
      'data-testid': 'undo',
      disabled: !canUndo,
      onClick: () => dispatch({ type: 'undo' })
    }, 'Undo'),
    React.createElement('button', {
      'data-testid': 'redo',
      disabled: !canRedo,
      onClick: () => dispatch({ type: 'redo' })
    }, 'Redo'),
    React.createElement('div', { 'data-testid': 'title' }, state.title || ''),
    React.createElement('div', { 'data-testid': 'past-length' }, past.length),
    React.createElement('div', { 'data-testid': 'future-length' }, future.length),
    React.createElement(ChildComponent)
  );
}


export function IgnoringUnknownActionReducer(state, action) {
  switch (action.type) {
    case 'edit': {
      const { patch } = action;
      const newPresent = { ...state.present, ...patch };
      return {
        past: [...state.past, state.present],
        present: newPresent,
        future: [],
        lastGroup: null,
      };
    }
    case 'undo': {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      const newPast = state.past.slice(0, -1);
      return {
        past: newPast,
        present: previous,
        future: [state.present, ...state.future],
        lastGroup: null,
      };
    }
    case 'redo': {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      const newFuture = state.future.slice(1);
      return {
        past: [...state.past, state.present],
        present: next,
        future: newFuture,
        lastGroup: null,
      };
    }
    default:
      return state;
  }
}
