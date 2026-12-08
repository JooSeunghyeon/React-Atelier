import { useReducer, useMemo } from 'react';

export function historyReducer(state, action) {
  switch (action.type) {
    case 'edit': {
      const { patch, group } = action;
      const newPresent = applyPatch(state.present, patch);
      
      if (deepEqual(newPresent, state.present)) {
        return state;
      }
      
      if (group && state.lastGroup === group) {
        return {
          ...state,
          present: newPresent,
          future: [],
        };
      }
      
      return {
        past: [...state.past, state.present],
        present: newPresent,
        future: [],
        lastGroup: group || null,
      };
    }
    
    case 'undo': {
      if (state.past.length === 0) {
        return state;
      }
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
      if (state.future.length === 0) {
        return state;
      }
      const next = state.future[0];
      const newFuture = state.future.slice(1);
      return {
        past: [...state.past, state.present],
        present: next,
        future: newFuture,
        lastGroup: null,
      };
    }
    
    case 'commit': {
      return {
        ...state,
        lastGroup: null,
      };
    }
    
    case 'reset': {
      return {
        past: [],
        present: action.initialState,
        future: [],
        lastGroup: null,
      };
    }
    
    default:
      throw new Error(`Unknown action type: ${action.type}`);
  }
}

function applyPatch(doc, patch) {
  return { ...doc, ...patch };
}

function deepEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function useHistory(initialState, options = {}) {
  const { limit = 50 } = options;
  
  if (typeof limit !== 'number' || limit <= 0 || !Number.isInteger(limit)) {
    throw new RangeError(`limit must be a positive integer, got ${limit}`);
  }
  
  const [state, dispatch] = useReducer(historyReducer, {
    past: [],
    present: initialState,
    future: [],
    lastGroup: null,
  });
  
  const limitedState = useMemo(() => {
    if (state.past.length > limit) {
      return {
        ...state,
        past: state.past.slice(state.past.length - limit),
      };
    }
    return state;
  }, [state, limit]);
  
  const canUndo = limitedState.past.length > 0;
  const canRedo = limitedState.future.length > 0;
  
  return {
    state: limitedState.present,
    past: limitedState.past,
    future: limitedState.future,
    canUndo,
    canRedo,
    dispatch,
  };
}
