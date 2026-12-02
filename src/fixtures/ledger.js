/**
 * The run's ledger of accounts: every account a test process signs up is written here before the
 * test goes on, and crossed out once deleted. Test processes can crash or be killed; the global
 * teardown reads the ledger and deletes whatever is still open, so no run leaves users behind.
 *
 * One JSON line per event in `reports/.ledger/<run>.jsonl` (git-ignored). Lines are appended with
 * O_APPEND, which keeps concurrent writers from different processes intact. The passwords are the
 * run's throwaway test passwords.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const LEDGER_DIR = join(import.meta.dirname, '../../reports/.ledger');

export class Ledger {
  /** @param {string} path */
  constructor(path) {
    this.path = path;
  }

  static forRun(run) {
    return new Ledger(join(LEDGER_DIR, `${run}.jsonl`));
  }

  /** The ledger of this process's run (`RUNLIST_LEDGER`, set by the global setup), if any. */
  static current() {
    return process.env.RUNLIST_LEDGER ? new Ledger(process.env.RUNLIST_LEDGER) : undefined;
  }

  created(username, passwords) {
    this.#write({ op: 'created', username, passwords: [...passwords] });
  }

  /** A test changed a password: cleanup must try it too. */
  password(username, password) {
    this.#write({ op: 'password', username, passwords: [password] });
  }

  deleted(username) {
    this.#write({ op: 'deleted', username });
  }

  /** Accounts created and not deleted: `[{ username, passwords }]`. */
  open() {
    if (!existsSync(this.path)) return [];
    const accounts = new Map();
    for (const line of readFileSync(this.path, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      const { op, username, passwords = [] } = JSON.parse(line);
      if (op === 'deleted') accounts.delete(username);
      else accounts.set(username, [...(accounts.get(username) ?? []), ...passwords]);
    }
    return [...accounts].map(([username, passwords]) => ({ username, passwords: [...new Set(passwords)] }));
  }

  remove() {
    rmSync(this.path, { force: true });
  }

  #write(entry) {
    mkdirSync(dirname(this.path), { recursive: true });
    appendFileSync(this.path, JSON.stringify(entry) + '\n', { flag: 'a' });
  }
}
