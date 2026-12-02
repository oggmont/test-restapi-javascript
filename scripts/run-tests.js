#!/usr/bin/env node
/**
 * Runs the API tests with node:test. Every Make target, npm script and the CI pipeline go through
 * this file, so a selection means the same thing everywhere.
 *
 *   node scripts/run-tests.js                                  everything but admin
 *   TAGS=p1 node scripts/run-tests.js                          smoke (any tag expression)
 *   TAGS='playlists and not limit' node scripts/run-tests.js
 *   CASE=T-PL-01-H1 node scripts/run-tests.js                  one case (or endpoint: CASE=T-PL-01)
 *   ADMIN=1 node scripts/run-tests.js                          admin tests too
 *   KNOWN_ISSUES=fail node scripts/run-tests.js                known API differences fail
 *   RERUN=1 node scripts/run-tests.js                          only what failed or broke last time
 *   node scripts/run-tests.js tests/playlists/pl-01-create.test.js   one file
 *
 * Environment: TAGS, CASE, ADMIN (1), WORKERS (test files in parallel, default 4), KNOWN_ISSUES
 * (xfail | fail), RERUN (1), BASE_URL and the admin credentials (or .env).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, globSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const REPORTS = join(ROOT, 'reports');
const SUMMARY = join(REPORTS, 'summary.json');

const env = process.env;
const args = process.argv.slice(2);
const flags = args.filter((a) => a.startsWith('-'));
const files = args.filter((a) => !a.startsWith('-'));
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

let testFiles = files.length
  ? files
  : globSync('tests/**/*.test.js', { cwd: ROOT }).filter((f) => !f.startsWith(join('tests', 'framework')));

// CASE: only the files that declare that ID (a file with no selected test still counts as one).
if (env.CASE && !files.length) {
  const id = env.CASE.match(/^(T-[A-Z]+-\d+|X-\d+)/)?.[1] ?? env.CASE;
  testFiles = testFiles.filter((f) => readFileSync(join(ROOT, f), 'utf8').includes(`'${id}'`));
}

// RERUN: the failed or broken tests of the last run (reports/summary.json), by exact name. node's
// --test-rerun-failures keys tests by source location, and every case is declared in cases.js.
let namePattern = env.CASE ? `^${escape(env.CASE)}` : undefined;
if (env.RERUN === '1') {
  const last = existsSync(SUMMARY) ? JSON.parse(readFileSync(SUMMARY, 'utf8')).results : [];
  const failed = last.filter((r) => r.status === 'failed' || r.status === 'broken');
  if (!failed.length) {
    console.log('Nothing to rerun: the last run had no failed or broken tests.');
    process.exit(0);
  }
  namePattern = `^(${failed.map((r) => escape(r.name)).join('|')})$`;
  testFiles = [...new Set(failed.map((r) => r.file))];
}

// Admin cases leave catalog rows in the dev DB: opt-in (ADMIN=1, or asking for one by its ID).
const admin = env.ADMIN === '1' || /ADM/.test(env.CASE ?? '') || /\badmin\b/.test(env.TAGS ?? '') || env.RERUN === '1';
const filter = [env.TAGS?.trim() && `(${env.TAGS.trim()})`, !admin && 'not admin'].filter(Boolean).join(' and ');

rmSync(join(REPORTS, 'allure-results'), { recursive: true, force: true });
mkdirSync(join(REPORTS, 'allure-results'), { recursive: true });

const nodeArgs = [
  '--env-file-if-exists=.env',
  '--disable-warning=ExperimentalWarning', // test tags are experimental in Node 26
  '--disable-warning=MaxListenersExceededWarning', // node:test internals: 3 reporters × many files
  '--test',
  '--test-global-setup=src/runner/global-setup.js',
  `--test-concurrency=${env.WORKERS || 4}`,
  ...(filter ? [`--experimental-test-tag-filter=${filter}`] : []),
  ...(namePattern ? [`--test-name-pattern=${namePattern}`] : []),
  '--test-reporter=spec',
  '--test-reporter-destination=stdout',
  '--test-reporter=junit',
  '--test-reporter-destination=reports/junit.xml',
  '--test-reporter=./src/reporters/allure.js',
  '--test-reporter-destination=reports/allure-reporter.log',
  ...flags,
  ...testFiles,
];

process.stderr.write(
  `\x1b[2m[runlist] node:test · ${testFiles.length} file(s) · tags: ${filter || '(all)'}` +
    `${env.CASE ? ` · case: ${env.CASE}` : ''} · workers: ${env.WORKERS || 4}` +
    ` · known issues: ${env.KNOWN_ISSUES === 'fail' ? 'fail' : 'xfail'}${env.RERUN === '1' ? ' · rerun' : ''}\x1b[0m\n`,
);
const result = spawnSync(process.execPath, nodeArgs, {
  cwd: ROOT,
  stdio: 'inherit',
  env: { ...env, ADMIN: admin ? '1' : '0', RUNLIST_TAG_FILTER: filter || '(none)' },
});
process.exit(result.status ?? 1);
