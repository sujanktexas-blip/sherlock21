import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResponseCache, hashInput } from '../lib/cache.ts';
import { createAsyncActionGuard, debounce } from '../utils/debounce.ts';

afterEach(() => {
  vi.useRealTimers();
});

describe('hashInput and ResponseCache efficiency', () => {
  it('produces deterministic 8-hex-char FNV-1a hashes', () => {
    const a = hashInput('hyderabad:wallet:tan');
    const b = hashInput('hyderabad:wallet:tan');
    const c = hashInput('hyderabad:wallet:black');
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{8}$/);
    expect(a).not.toBe(c);
  });

  it('caches resolved values and deduplicates concurrent in-flight promises', async () => {
    const cache = new ResponseCache<string>(10_000);
    let calls = 0;
    const compute = () =>
      new Promise<string>((resolve) => {
        calls += 1;
        setTimeout(() => resolve(`result-${calls}`), 20);
      });

    // Two simultaneous requests share one computation
    const [r1, r2] = await Promise.all([
      cache.getOrCompute('same-key', compute),
      cache.getOrCompute('same-key', compute),
    ]);
    expect(calls).toBe(1);
    expect(r1).toBe('result-1');
    expect(r2).toBe('result-1');

    // Subsequent request hits cache without calling compute
    const r3 = await cache.getOrCompute('same-key', compute);
    expect(calls).toBe(1);
    expect(r3).toBe('result-1');
  });

  it('expires entries after TTL and does not cache rejected promises', async () => {
    vi.useFakeTimers();
    const cache = new ResponseCache<number>(1000);

    await expect(
      cache.getOrCompute('fail-key', async () => {
        throw new Error('transient failure');
      }),
    ).rejects.toThrow('transient failure');

    // Subsequent call retries cleanly
    const recovered = await cache.getOrCompute('fail-key', async () => 42);
    expect(recovered).toBe(42);
    expect(cache.get('fail-key')).toBe(42);

    vi.advanceTimersByTime(1500);
    expect(cache.get('fail-key')).toBeUndefined();
  });

  it('evicts the oldest entry once capacity (200) is reached and clears completely', () => {
    const cache = new ResponseCache<number>(60_000);
    for (let i = 0; i < 205; i += 1) {
      cache.set(`k-${i}`, i);
    }
    expect(cache.get('k-0')).toBeUndefined();
    expect(cache.get('k-204')).toBe(204);

    cache.clear();
    expect(cache.get('k-204')).toBeUndefined();
  });
});

describe('debounce and createAsyncActionGuard', () => {
  it('coalesces rapid calls into a single invocation and supports cancel()', () => {
    vi.useFakeTimers();
    const spy = vi.fn();
    const debounced = debounce(spy, 200);

    debounced('a');
    debounced('ab');
    debounced('abc');
    expect(spy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(200);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith('abc');

    debounced('cancelled');
    debounced.cancel();
    vi.advanceTimersByTime(300);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('blocks overlapping and cooldown double-submissions', async () => {
    vi.useFakeTimers();
    const guard = createAsyncActionGuard(300);
    let runs = 0;

    const firstPromise = guard(async () => {
      runs += 1;
      await new Promise((r) => setTimeout(r, 100));
      return 'done';
    });

    // Overlapping call while first is in flight -> ignored
    const overlapping = await guard(async () => {
      runs += 1;
      return 'should-skip';
    });
    expect(overlapping).toBeNull();

    vi.advanceTimersByTime(100);
    await expect(firstPromise).resolves.toBe('done');
    expect(runs).toBe(1);

    // Call during cooldown window -> ignored
    vi.advanceTimersByTime(150);
    const duringCooldown = await guard(async () => {
      runs += 1;
      return 'too-soon';
    });
    expect(duringCooldown).toBeNull();

    // After cooldown expires -> allowed
    vi.advanceTimersByTime(200);
    const afterCooldown = await guard(async () => {
      runs += 1;
      return 'ok';
    });
    expect(afterCooldown).toBe('ok');
    expect(runs).toBe(2);
  });
});
