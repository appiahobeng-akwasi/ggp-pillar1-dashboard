// The health check (decisions 66 and 128): a part is down only after two failed tries, and
// answers are kept so the open address cannot load the database or the file store.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answers, checkHealth, keptHealth, KEEP_DOWN_MS, KEEP_OK_MS, PROBE_MS, PROBE_PAUSE_MS, type Health } from '../../src/lib/health';

const OK: Health = { status: 'ok', database: 'ok', storage: 'ok' };
const DOWN: Health = { status: 'down', database: 'ok', storage: 'down' };
const quick = { pauseMs: 0 };

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('answers', () => {
  it('is ok on the first try when the part answers', async () => {
    const probe = vi.fn(async () => true);
    expect(await answers(probe, quick)).toBe('ok');
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it('tries again after one failure, so a slow first check on a fresh server is not "down"', async () => {
    const probe = vi.fn<() => Promise<boolean>>().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    expect(await answers(probe, quick)).toBe('ok');
    expect(probe).toHaveBeenCalledTimes(2);
  });

  it('counts an error as a failed try', async () => {
    const probe = vi.fn<() => Promise<boolean>>().mockRejectedValueOnce(new Error('refused')).mockResolvedValueOnce(true);
    expect(await answers(probe, quick)).toBe('ok');
    expect(probe).toHaveBeenCalledTimes(2);
  });

  it('counts a probe that throws before returning a promise as a failed try', async () => {
    const probe = vi.fn((): Promise<boolean> => {
      throw new Error('not configured');
    });
    expect(await answers(probe, quick)).toBe('down');
    expect(probe).toHaveBeenCalledTimes(2);
  });

  it('is down after two failures, and does not try a third time', async () => {
    const probe = vi.fn(async () => false);
    expect(await answers(probe, quick)).toBe('down');
    expect(probe).toHaveBeenCalledTimes(2);
  });

  it('gives each try its time limit, then is down', async () => {
    const probe = vi.fn(() => new Promise<boolean>(() => {}));
    let result: string | undefined;
    void answers(probe).then((r) => (result = r));
    await vi.advanceTimersByTimeAsync(PROBE_MS - 1);
    expect(probe).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1 + PROBE_PAUSE_MS);
    expect(probe).toHaveBeenCalledTimes(2);
    expect(result).toBeUndefined();
    await vi.advanceTimersByTimeAsync(PROBE_MS);
    expect(result).toBe('down');
  });

  it('is ok when the first try runs out of time and the second answers', async () => {
    const probe = vi
      .fn<() => Promise<boolean>>()
      .mockImplementationOnce(() => new Promise<boolean>(() => {}))
      .mockResolvedValueOnce(true);
    const result = answers(probe);
    await vi.advanceTimersByTimeAsync(PROBE_MS + PROBE_PAUSE_MS);
    expect(await result).toBe('ok');
  });
});

describe('checkHealth', () => {
  it('is ok only when both parts answer', async () => {
    expect(await checkHealth({ database: async () => true, storage: async () => true }, quick)).toEqual(OK);
    expect(await checkHealth({ database: async () => true, storage: async () => false }, quick)).toEqual(DOWN);
    expect(await checkHealth({ database: async () => false, storage: async () => true }, quick)).toEqual({ status: 'down', database: 'down', storage: 'ok' });
  });

  it('never rejects, whatever the probes do', async () => {
    const broken = () => Promise.reject(new Error('boom'));
    expect(await checkHealth({ database: broken, storage: broken }, quick)).toEqual({ status: 'down', database: 'down', storage: 'down' });
  });

  it('checks both parts at the same time', async () => {
    const started: string[] = [];
    const slow = (name: string) => () => {
      started.push(name);
      return new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 1000));
    };
    const result = checkHealth({ database: slow('database'), storage: slow('storage') }, quick);
    await vi.advanceTimersByTimeAsync(0);
    expect(started).toEqual(['database', 'storage']);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await result).toEqual(OK);
  });
});

describe('keptHealth', () => {
  it('keeps an ok answer for ten seconds, however often it is asked', async () => {
    let time = 0;
    const check = vi.fn(async () => OK);
    const health = keptHealth(check, () => time);
    expect(await health()).toEqual(OK);
    time = KEEP_OK_MS;
    expect(await health()).toEqual(OK);
    expect(check).toHaveBeenCalledTimes(1);
    time = KEEP_OK_MS + 1;
    await health();
    expect(check).toHaveBeenCalledTimes(2);
  });

  it('keeps a down answer only briefly, so a recovery shows within two seconds', async () => {
    let time = 0;
    const check = vi.fn<() => Promise<Health>>().mockResolvedValueOnce(DOWN).mockResolvedValue(OK);
    const health = keptHealth(check, () => time);
    expect(await health()).toEqual(DOWN);
    time = KEEP_DOWN_MS;
    expect(await health()).toEqual(DOWN);
    expect(check).toHaveBeenCalledTimes(1);
    time = KEEP_DOWN_MS + 1;
    expect(await health()).toEqual(OK);
    expect(check).toHaveBeenCalledTimes(2);
  });

  it('runs one check at a time: callers that arrive during a check share its answer', async () => {
    let finish: (health: Health) => void = () => {};
    const check = vi.fn(() => new Promise<Health>((resolve) => (finish = resolve)));
    const health = keptHealth(check, () => 0);
    const first = health();
    const second = health();
    expect(check).toHaveBeenCalledTimes(1);
    finish(OK);
    expect(await first).toEqual(OK);
    expect(await second).toEqual(OK);
  });

  it('counts the keep time from when the answer arrived, not from when the check began', async () => {
    let time = 0;
    let finish: (health: Health) => void = () => {};
    const check = vi.fn(() => new Promise<Health>((resolve) => (finish = resolve)));
    const health = keptHealth(check, () => time);
    const slow = health();
    time = 6000; // a check that used both tries on a part that is down
    finish(DOWN);
    await slow;
    time = 6000 + KEEP_DOWN_MS;
    void health();
    expect(check).toHaveBeenCalledTimes(1);
  });
});
