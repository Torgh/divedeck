/**
 * lib/server/files.ts for the phone app (swapped in vite.config.mts): only this app writes the log
 * here, so a lock is a queue in memory.
 */
export class LockTimeoutError extends Error {}

const queues = new Map<string, Promise<unknown>>();

export function withLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const mine = (queues.get(name) ?? Promise.resolve()).then(fn, fn);
  queues.set(name, mine);
  const done = () => {
    if (queues.get(name) === mine) queues.delete(name);
  };
  mine.then(done, done);
  return mine;
}
