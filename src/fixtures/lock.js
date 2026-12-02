/**
 * A lock shared by every test process of a run, for the `serial` cases that compare a shared
 * counter before and after (§3 rule 9): an artist's `follower_count`, the owner's followers.
 * `mkdir` is atomic on every file system, so the lock is a directory.
 */
import { mkdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const STALE_MS = 120_000;
const TIMEOUT_MS = 180_000;

/**
 * Run `fn` while holding the lock `name` of run `run`.
 * @template T
 * @param {string} run
 * @param {string} name
 * @param {() => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function withLock(run, name, fn) {
  const dir = join(tmpdir(), `runlist-${run}-${name}.lock`);
  const started = Date.now();
  for (;;) {
    try {
      mkdirSync(dir);
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      if (isStale(dir)) rmSync(dir, { recursive: true, force: true });
      if (Date.now() - started > TIMEOUT_MS) throw new Error(`Timed out waiting for lock ${name}`, { cause: e });
      await sleep(50 + Math.random() * 100);
    }
  }
  try {
    return await fn();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function isStale(dir) {
  try {
    return Date.now() - statSync(dir).mtimeMs > STALE_MS;
  } catch {
    return false;
  }
}
