/**
 * node:test global setup (`--test-global-setup`): runs once in the runner process, before any test
 * process starts and after the last one ends.
 *
 * - refuses to start unless BASE_URL is the local dev stack (config.assertDev);
 * - creates the run data of §4.5 and passes it to the test processes in `RUNLIST_RUN_DATA`;
 * - at the end, deletes the run's users and every account left open in the run's ledger (a test
 *   process that crashed or was killed), so a run leaves nothing behind.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { settings } from '../config.js';
import { Ledger } from '../fixtures/ledger.js';
import { RunData, newRunId } from '../fixtures/run-data.js';
import { deleteAccount } from '../fixtures/test-user.js';

const REPORTS = join(import.meta.dirname, '../../reports');

/** @type {RunData | undefined} */
let data;
/** @type {Ledger | undefined} */
let ledger;

export async function globalSetup() {
  const s = settings(); // throws NotDevError for anything but dev
  const run = process.env.RUNLIST_RUN ?? newRunId();
  ledger = Ledger.forRun(run);
  process.env.RUNLIST_RUN = run;
  process.env.RUNLIST_LEDGER = ledger.path;
  data = await RunData.create(run, ledger);
  process.env.RUNLIST_RUN_DATA = JSON.stringify(data);
  writeRunInfo(run, s);
  log(`run ${run} against ${s.baseUrl}: 4 users, 3 playlists, catalog resolved`);
}

export async function globalTeardown() {
  if (!data || !ledger) return;
  const warnings = await data.close(ledger);
  const open = ledger.open();
  for (const { username, passwords } of open) {
    if (await deleteAccount(username, passwords)) ledger.deleted(username);
    else warnings.push(`couldn't delete user ${username}`);
  }
  const left = ledger.open();
  if (left.length === 0) ledger.remove();
  log(
    `run ${data.run}: cleaned up` +
      (open.length ? ` (also ${open.length} account(s) a test process left behind)` : '') +
      (left.length ? `; ${left.length} remain, see ${ledger.path} or run make sweep` : ''),
  );
  for (const w of warnings) log(`warning: ${w}`);
}

/** Facts about the run for the report (Allure environment) and the summary. */
function writeRunInfo(run, s) {
  const dir = join(REPORTS, 'allure-results');
  mkdirSync(dir, { recursive: true });
  const env = {
    BASE_URL: s.baseUrl,
    Run: run,
    Node: process.version,
    'Known issues': s.knownIssues,
    'Admin tests': process.env.ADMIN === '1' ? 'included' : 'excluded',
    'Tag filter': process.env.RUNLIST_TAG_FILTER ?? '(none)',
  };
  writeFileSync(
    join(dir, 'environment.properties'),
    Object.entries(env)
      .map(([k, v]) => `${k.replaceAll(' ', '\\ ')}=${v}`)
      .join('\n') + '\n',
  );
}

function log(message) {
  process.stderr.write(`\x1b[2m[runlist] ${message}\x1b[0m\n`);
}
