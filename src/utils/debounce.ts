/**
 * Pure debouncing and leading-edge action guard utilities to prevent redundant
 * user clicks or repeated AI API invocations.
 */

export interface DebouncedFunction<TArgs extends unknown[]> {
  (...args: TArgs): void;
  cancel: () => void;
}

/**
 * Delays invoking `fn` until after `delayMs` milliseconds have elapsed since the last call.
 */
export function debounce<TArgs extends unknown[]>(
  fn: (...args: TArgs) => void,
  delayMs: number,
): DebouncedFunction<TArgs> {
  let timer: ReturnType<typeof setTimeout> | null = null;

  const debounced = (...args: TArgs) => {
    if (timer !== null) {
      clearTimeout(timer);
    }
    timer = setTimeout(() => {
      timer = null;
      fn(...args);
    }, Math.max(0, delayMs));
  };

  debounced.cancel = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  return debounced;
}

/**
 * Prevents an async action from re-running while a previous invocation is still in flight
 * or within a brief cooldown window.
 */
export function createAsyncActionGuard(cooldownMs = 400) {
  let active = false;
  let lastFinishedAt = 0;

  return async function runGuarded<T>(task: () => Promise<T>): Promise<T | null> {
    const now = Date.now();
    if (active || now - lastFinishedAt < cooldownMs) {
      return null;
    }
    active = true;
    try {
      return await task();
    } finally {
      active = false;
      lastFinishedAt = Date.now();
    }
  };
}
