// The health check's logic (decisions 66 and 128), kept apart from the page so it can be tested:
// each part is tried twice before it counts as down, and an answer is kept for a short time so
// the open address cannot be used to load the database or the file store.

export type Part = 'ok' | 'down';
export type Health = { status: Part; database: Part; storage: Part };
/** A probe answers true when its part is reachable. False, an error or no answer in time all count as a failure. */
export type Probe = () => Promise<boolean>;

/** How long one try may take. */
export const PROBE_MS = 3000;
/** A part is down only after this many failed tries: a freshly started server is often slow on its first. */
export const PROBE_TRIES = 2;
/** The wait between tries. */
export const PROBE_PAUSE_MS = 250;
/** How long an "ok" answer is kept. */
export const KEEP_OK_MS = 10_000;
/** How long a "down" answer is kept: short, so a recovery shows quickly, but not zero (see the top of the file). */
export const KEEP_DOWN_MS = 2000;

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function oneTry(probe: Probe, ms: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), ms);
  });
  try {
    return (await Promise.race([Promise.resolve().then(probe), late])) === true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Whether one part answers, trying again before calling it down. Never rejects. */
export async function answers(probe: Probe, options: { ms?: number; tries?: number; pauseMs?: number } = {}): Promise<Part> {
  const { ms = PROBE_MS, tries = PROBE_TRIES, pauseMs = PROBE_PAUSE_MS } = options;
  for (let attempt = 1; attempt <= tries; attempt++) {
    if (await oneTry(probe, ms)) return 'ok';
    if (attempt < tries && pauseMs > 0) await pause(pauseMs);
  }
  return 'down';
}

/** Checks both parts at the same time. Never rejects. */
export async function checkHealth(probes: { database: Probe; storage: Probe }, options?: Parameters<typeof answers>[1]): Promise<Health> {
  const [database, storage] = await Promise.all([answers(probes.database, options), answers(probes.storage, options)]);
  return { status: database === 'ok' && storage === 'ok' ? 'ok' : 'down', database, storage };
}

/**
 * Keeps the last answer: however often the address is asked, one check runs at a time, and the
 * next starts only once the kept answer is older than its limit, counted from when it arrived.
 */
export function keptHealth(check: () => Promise<Health>, now: () => number = Date.now): () => Promise<Health> {
  let running: Promise<Health> | undefined;
  let last: { at: number; health: Health } | undefined;
  return () => {
    if (running) return running;
    if (last && now() - last.at <= (last.health.status === 'ok' ? KEEP_OK_MS : KEEP_DOWN_MS)) return Promise.resolve(last.health);
    running = check()
      .then((health) => {
        last = { at: now(), health };
        return health;
      })
      .finally(() => {
        running = undefined;
      });
    return running;
  };
}
