import { describe, expect, it, vi } from 'vitest';
import { withTimeout } from './folderAccess';

describe('withTimeout', () => {
  it('passes through a value that arrives in time', async () => {
    await expect(withTimeout(Promise.resolve('granted'), 50, 'prompt')).resolves.toBe('granted');
  });

  it('falls back when the promise never settles (hung permission check after a reboot)', async () => {
    vi.useFakeTimers();
    const p = withTimeout(new Promise<string>(() => {}), 3000, 'prompt');
    vi.advanceTimersByTime(3000);
    await expect(p).resolves.toBe('prompt');
    vi.useRealTimers();
  });

  it('falls back when the promise rejects', async () => {
    await expect(withTimeout(Promise.reject(new Error('x')), 50, 'prompt')).resolves.toBe('prompt');
  });
});
