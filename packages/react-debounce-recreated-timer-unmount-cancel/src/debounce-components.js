import { useState, useMemo, useRef, useEffect, useLayoutEffect } from 'react';
import { createDebounce } from './debounce.js';

export function useDesignARecreated(onSearch, category, clock) {
  const [query, setQuery] = useState('');
  const debounced = createDebounce((q) => onSearch(q, category), 300, {
    setTimeout: clock.setTimeout.bind(clock),
    clearTimeout: clock.clearTimeout.bind(clock),
  });

  const handleChange = (value) => {
    setQuery(value);
    if (value) {
      debounced(value);
    }
  };

  return { query, handleChange, debounced };
}

export function useDesignBStaleClosure(onSearch, category, clock) {
  const [query, setQuery] = useState('');
  const debounced = useMemo(
    () => createDebounce((q) => onSearch(q, category), 300, {
      setTimeout: clock.setTimeout.bind(clock),
      clearTimeout: clock.clearTimeout.bind(clock),
    }),
    []
  );

  const handleChange = (value) => {
    setQuery(value);
    if (value) {
      debounced(value);
    }
  };

  return { query, handleChange, debounced };
}

export function useDesignCNoCleanup(onSearch, category, clock) {
  const [query, setQuery] = useState('');

  const latestRef = useRef();
  useLayoutEffect(() => {
    latestRef.current = { onSearch, category };
  });

  const debouncedWithLatest = useMemo(
    () => createDebounce((q) => {
      const { onSearch, category } = latestRef.current;
      onSearch(q, category);
    }, 300, {
      setTimeout: clock.setTimeout.bind(clock),
      clearTimeout: clock.clearTimeout.bind(clock),
    }),
    []
  );

  const handleChange = (value) => {
    setQuery(value);
    if (value) {
      debouncedWithLatest(value);
    }
  };

  return { query, handleChange, debounced: debouncedWithLatest };
}

export function useDesignDLatestRefWithCleanup(onSearch, category, clock) {
  const [query, setQuery] = useState('');

  const latestRef = useRef();
  useLayoutEffect(() => {
    latestRef.current = { onSearch, category };
  });

  const debounced = useMemo(
    () => createDebounce((q) => {
      const { onSearch, category } = latestRef.current;
      onSearch(q, category);
    }, 300, {
      setTimeout: clock.setTimeout.bind(clock),
      clearTimeout: clock.clearTimeout.bind(clock),
    }),
    []
  );

  useEffect(() => {
    return () => {
      debounced.cancel();
    };
  }, [debounced]);

  const handleChange = (value) => {
    setQuery(value);
    if (value) {
      debounced(value);
    }
  };

  const handleSubmit = () => {
    debounced.flush();
  };

  return { query, handleChange, handleSubmit, debounced };
}

export function useDesignEEffectTimer(onSearch, category, clock) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!query) return;
    const id = clock.setTimeout(() => {
      onSearch(query, category);
    }, 300);
    return () => clock.clearTimeout(id);
  }, [query, category, onSearch, clock]);

  const handleChange = (value) => {
    setQuery(value);
  };

  return { query, handleChange };
}
