/**
 * A node:test reporter that writes Allure results, plus `reports/summary.json` for the summary and
 * quality gate (scripts/summary.js). No Allure adapter needed: a reporter is an async generator
 * over the runner's events, and each finished test becomes one `<uuid>-result.json`.
 *
 * Labels come from the test's tags and names: epic = area, feature = endpoint
 * (`T-PL-01 POST /playlists`), story = category, severity = priority, tag = every tag. Known API
 * differences (TODO failures of `knownIssue` cases) are `skipped` with a link to their finding;
 * assertion and contract failures are `failed` (product errors); anything else is `broken`.
 *
 *   node --test --test-reporter=./src/reporters/allure.js --test-reporter-destination=reports/allure-reporter.log
 */
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { join, relative } from 'node:path';
import { AREAS, CATEGORIES, SEVERITY } from '../runner/tags.js';

const ROOT = join(import.meta.dirname, '../..');
const RESULTS = join(ROOT, 'reports', 'allure-results');
const SUMMARY = join(ROOT, 'reports', 'summary.json');
const FINDINGS_URL = 'https://github.com/oggmont/test-restapi-javascript/blob/main/docs/FINDINGS.md';
const AREA_NAMES = new Set(Object.values(AREAS));
const CATEGORY_NAMES = new Set(Object.values(CATEGORIES));

export default async function* allureReporter(source) {
  mkdirSync(RESULTS, { recursive: true });
  const summary = { started: new Date().toISOString(), results: [] };
  for await (const { type, data } of source) {
    if ((type !== 'test:pass' && type !== 'test:fail') || data.details?.type === 'suite' || !testFile(data)) continue;
    // A file whose tests were all filtered out is reported as one "test" named after the file.
    if (/\.test\.js$/.test(data.name)) continue;
    const result = toAllure(type, data);
    writeFileSync(join(RESULTS, `${result.uuid}-result.json`), JSON.stringify(result));
    summary.results.push(toSummary(result, data));
  }
  summary.finished = new Date().toISOString();
  writeFileSync(SUMMARY, JSON.stringify(summary, null, 2));
  yield `${summary.results.length} Allure results in ${relative(ROOT, RESULTS)}\n`;
}

/** The test file: `file` is where test() was called (src/runner/cases.js), `entryFile` the file run. */
const testFile = (data) => data.entryFile ?? data.file;

/** node:test lowercases tags: `f-03` → `F-03`. */
const findingOf = (tags) => tags.find((t) => /^f-\d+$/i.test(t))?.toUpperCase();

function toAllure(type, data) {
  const file = relative(ROOT, testFile(data));
  const tags = data.tags ?? [];
  const area = tags.find((t) => AREA_NAMES.has(t)) ?? 'other';
  const category = tags.find((t) => CATEGORY_NAMES.has(t));
  const priority = tags.find((t) => t in SEVERITY);
  const finding = findingOf(tags);
  const feature = data.classname || (area === 'cross' ? 'Cross-cutting (§10)' : file);
  const stop = Date.now();
  const { status, statusDetails } = statusOf(type, data, finding);
  const historyId = hash(`${file}#${data.name}`);
  return {
    uuid: randomUUID(),
    historyId,
    testCaseId: historyId,
    name: data.name,
    fullName: `${file}#${data.name}`,
    status,
    statusDetails,
    stage: 'finished',
    start: Math.round(stop - (data.details?.duration_ms ?? 0)),
    stop,
    labels: [
      { name: 'epic', value: capitalize(area) },
      { name: 'feature', value: feature },
      ...(category ? [{ name: 'story', value: category }] : []),
      { name: 'severity', value: SEVERITY[priority] ?? 'normal' },
      { name: 'parentSuite', value: capitalize(area) },
      { name: 'suite', value: feature },
      ...tags.map((value) => ({ name: 'tag', value: /^f-\d+$/.test(value) ? value.toUpperCase() : value })),
      { name: 'framework', value: 'node:test' },
      { name: 'language', value: 'javascript' },
      { name: 'host', value: hostname() },
      { name: 'package', value: file.replaceAll('/', '.') },
    ],
    links: finding ? [{ name: finding, url: `${FINDINGS_URL}#${finding.toLowerCase()}`, type: 'issue' }] : [],
    parameters: [],
    steps: [],
    attachments: [],
  };
}

function statusOf(type, data, finding) {
  if (type === 'test:pass') {
    if (data.skip !== undefined) return { status: 'skipped', statusDetails: { message: reason(data.skip, 'skipped') } };
    return { status: 'passed', statusDetails: {} };
  }
  const error = data.details?.error;
  const cause = error?.cause ?? error;
  const message = cause?.message ?? String(error);
  const trace = cause?.stack;
  if (data.todo !== undefined) {
    return {
      status: 'skipped',
      statusDetails: { known: true, message: `Known API difference ${finding ?? ''}: ${message}`, trace },
    };
  }
  const assertion =
    cause?.code === 'ERR_ASSERTION' || cause?.name === 'AssertionError' || cause?.name === 'ContractViolation';
  const timeout = error?.failureType === 'testTimeoutFailure';
  return { status: assertion && !timeout ? 'failed' : 'broken', statusDetails: { message, trace } };
}

function toSummary(result, data) {
  const tags = data.tags ?? [];
  return {
    name: result.name,
    file: relative(ROOT, testFile(data)),
    status: result.statusDetails.known ? 'known' : result.status,
    finding: findingOf(tags),
    tags,
    durationMs: Math.round(data.details?.duration_ms ?? 0),
    message: result.statusDetails.message?.split('\n--- exchange ---')[0].slice(0, 500),
  };
}

const reason = (value, fallback) => (typeof value === 'string' ? value : fallback);
const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const hash = (s) => createHash('md5').update(s).digest('hex');
