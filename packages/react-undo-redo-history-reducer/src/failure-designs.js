import React, { useState, useReducer } from 'react';

export function failureAReducer(state, action) {
  switch (action.type) {
    case 'edit': {
      const { patch } = action;
      const newPresent = { ...state.present, ...patch };
      return {
        past: [...state.past, state.present],
        present: newPresent,
        future: state.future,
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
      };
    }
    default:
      return state;
  }
}

export function FailureANoFutureClear({ initialDoc }) {
  const [state, dispatch] = useReducer(failureAReducer, {
    past: [],
    present: initialDoc,
    future: [],
  });

  return React.createElement('div', null,
    React.createElement('input', {
      value: state.present.title || '',
      onChange: (e) => dispatch({ type: 'edit', patch: { title: e.target.value } })
    }),
    React.createElement('button', {
      disabled: state.past.length === 0,
      onClick: () => dispatch({ type: 'undo' })
    }, 'Undo'),
    React.createElement('button', {
      disabled: state.future.length === 0,
      onClick: () => dispatch({ type: 'redo' })
    }, 'Redo'),
    React.createElement('div', { 'data-testid': 'title' }, state.present.title || ''),
    React.createElement('div', { 'data-testid': 'past-length' }, state.past.length),
    React.createElement('div', { 'data-testid': 'future-length' }, state.future.length)
  );
}

export function failureBReducer(state, action) {
  switch (action.type) {
    case 'edit': {
      const { patch } = action;
      const newPresent = { ...state.present, ...patch };
      return {
        past: [...state.past, state.present],
        present: newPresent,
        future: [],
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
      };
    }
    default:
      return state;
  }
}

export function FailureBEveryKeystroke({ initialDoc }) {
  const [state, dispatch] = useReducer(failureBReducer, {
    past: [],
    present: initialDoc,
    future: [],
  });

  return React.createElement('div', null,
    React.createElement('input', {
      value: state.present.title,
      onChange: (e) => dispatch({ type: 'edit', patch: { title: e.target.value } })
    }),
    React.createElement('button', {
      disabled: state.past.length === 0,
      onClick: () => dispatch({ type: 'undo' })
    }, 'Undo'),
    React.createElement('button', {
      disabled: state.future.length === 0,
      onClick: () => dispatch({ type: 'redo' })
    }, 'Redo'),
    React.createElement('div', { 'data-testid': 'title' }, state.present.title),
    React.createElement('div', { 'data-testid': 'past-length' }, state.past.length)
  );
}

export function failureCReducer(state, action) {
  switch (action.type) {
    case 'edit': {
      const { patch } = action;
      state.present.tags.push(...(patch.tags || []));
      if (patch.title !== undefined) {
        state.present.title = patch.title;
      }
      if (patch.body !== undefined) {
        state.present.body = patch.body;
      }
      return {
        past: [...state.past, state.present],
        present: state.present,
        future: [],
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
      };
    }
    default:
      return state;
  }
}

export function FailureCSharedReference({ initialDoc }) {
  const [state, dispatch] = useReducer(failureCReducer, {
    past: [],
    present: { ...initialDoc, tags: [...initialDoc.tags] },
    future: [],
  });

  const addTag = (tag) => {
    dispatch({ type: 'edit', patch: { tags: [tag] } });
  };

  return React.createElement('div', null,
    React.createElement('input', {
      value: state.present.title || '',
      onChange: (e) => dispatch({ type: 'edit', patch: { title: e.target.value } })
    }),
    React.createElement('button', {
      onClick: () => addTag('tag1')
    }, 'Add Tag'),
    React.createElement('button', {
      disabled: state.past.length === 0,
      onClick: () => dispatch({ type: 'undo' })
    }, 'Undo'),
    React.createElement('button', {
      disabled: state.future.length === 0,
      onClick: () => dispatch({ type: 'redo' })
    }, 'Redo'),
    React.createElement('div', { 'data-testid': 'title' }, state.present.title || ''),
    React.createElement('div', { 'data-testid': 'tags' }, (state.present.tags || []).join(',')),
    React.createElement('div', { 'data-testid': 'past-length' }, state.past.length)
  );
}

export function failureDReducer(state, action) {
  switch (action.type) {
    case 'edit': {
      const { patch } = action;
      const newPresent = { ...state.present, ...patch };
      return {
        past: [...state.past, state.present],
        present: newPresent,
        future: [],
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
      };
    }
    default:
      return state;
  }
}

export function FailureDUnlimitedHistory({ initialDoc }) {
  const [state, dispatch] = useReducer(failureDReducer, {
    past: [],
    present: initialDoc,
    future: [],
  });

  return React.createElement('div', null,
    React.createElement('input', {
      value: state.present.title || '',
      onChange: (e) => dispatch({ type: 'edit', patch: { title: e.target.value } })
    }),
    React.createElement('button', {
      disabled: state.past.length === 0,
      onClick: () => dispatch({ type: 'undo' })
    }, 'Undo'),
    React.createElement('button', {
      disabled: state.future.length === 0,
      onClick: () => dispatch({ type: 'redo' })
    }, 'Redo'),
    React.createElement('div', { 'data-testid': 'title' }, state.present.title || ''),
    React.createElement('div', { 'data-testid': 'past-length' }, state.past.length)
  );
}
