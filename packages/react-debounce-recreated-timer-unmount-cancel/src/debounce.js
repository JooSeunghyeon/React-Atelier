export function createFakeClock() {
  let currentTime = 0;
  let timers = [];
  let nextId = 1;

  return {
    setTimeout(callback, ms) {
      const id = nextId++;
      timers.push({
        id,
        callback,
        executeAt: currentTime + ms,
        cancelled: false,
      });
      return id;
    },

    clearTimeout(id) {
      const timer = timers.find(t => t.id === id);
      if (timer) {
        timer.cancelled = true;
      }
    },

    advance(ms) {
      const targetTime = currentTime + ms;
      currentTime = targetTime;
      
      while (true) {
        const pending = timers.filter(t => !t.cancelled && t.executeAt <= targetTime);
        if (pending.length === 0) break;
        
        pending.sort((a, b) => {
          if (a.executeAt !== b.executeAt) return a.executeAt - b.executeAt;
          return a.id - b.id;
        });
        
        const timer = pending[0];
        const index = timers.indexOf(timer);
        if (index !== -1) {
          timers.splice(index, 1);
        }
        
        try {
          timer.callback();
        } catch (err) {
          timers = timers.filter(t => !t.cancelled);
          throw err;
        }
      }
      
      timers = timers.filter(t => !t.cancelled);
    },

    now() {
      return currentTime;
    },

    reset() {
      currentTime = 0;
      timers = [];
      nextId = 1;
    },

    pendingCount() {
      return timers.filter(t => !t.cancelled && t.executeAt > currentTime).length;
    },
  };
}

export function createDebounce(fn, wait, timerFunctions = { setTimeout, clearTimeout }) {
  let timeoutId = null;
  let pendingArgs = null;

  function debounced(...args) {
    pendingArgs = args;
    if (timeoutId !== null) {
      timerFunctions.clearTimeout(timeoutId);
    }
    timeoutId = timerFunctions.setTimeout(() => {
      timeoutId = null;
      const argsToCall = pendingArgs;
      pendingArgs = null;
      if (argsToCall === null) return;
      fn(...argsToCall);
    }, wait);
  }

  debounced.cancel = function() {
    if (timeoutId !== null) {
      timerFunctions.clearTimeout(timeoutId);
      timeoutId = null;
    }
    pendingArgs = null;
  };

  debounced.flush = function() {
    if (timeoutId !== null) {
      timerFunctions.clearTimeout(timeoutId);
      timeoutId = null;
      const argsToCall = pendingArgs;
      pendingArgs = null;
      if (argsToCall !== null) {
        fn(...argsToCall);
      }
    }
  };

  debounced.pending = function() {
    return timeoutId !== null;
  };

  return debounced;
}
