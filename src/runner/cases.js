/**
 * How a test file states the design's cases (API-Test-Design.md §7, §9): one `endpoint()` per
 * endpoint ID, one `testCase()` per row. The ID starts the test name, so reports trace back to the
 * design; the tags (area, category, priority) come from the ID.
 *
 *   endpoint('T-PL-01', 'POST /playlists', () => {
 *     testCase('H1', 'create with tracks', async ({ owner, catalog }) => { … });
 *     testCase('L2', '21st owned playlist', { p3: true }, async ({ scope }) => { … });
 *     testCase('I4', 'mismatch', { knownIssue: 'F-09' }, async (ctx) => { … });
 *   });
 *
 * Every case gets a fresh {@link Scope}: whatever the case creates is deleted when it ends.
 *
 * Options: `p3` (priority 3), `serial` (compares a shared counter: tag + lock), `lock` (a named
 * lock without the serial tag), `knownIssue: 'F-nn'` (docs/FINDINGS.md), `skip: 'reason'`,
 * `timeout` (ms).
 *
 * Known issues run as **strict expected failures**: a failure is reported as TODO (it doesn't fail
 * the run) with the finding in the message; a pass fails as `XPASS(strict)`, so the mark gets
 * removed once the API is fixed. `KNOWN_ISSUES=fail` makes them ordinary tests.
 */
import { describe, test } from 'node:test';
import { settings } from '../config.js';
import { Session } from '../api/session.js';
import { withLock } from '../fixtures/lock.js';
import { Scope } from '../fixtures/scope.js';
import { runData } from './run-context.js';
import { areaOf, tagsOf } from './tags.js';

/**
 * @typedef {object} CaseOptions
 * @property {boolean} [p3]
 * @property {boolean} [serial]
 * @property {string} [lock]
 * @property {string} [knownIssue]
 * @property {string} [skip]
 * @property {number} [timeout]
 */

/**
 * @typedef {object} CaseContext  what each case receives (the fixtures of §4)
 * @property {import('node:test').TestContext} t
 * @property {import('../fixtures/run-data.js').RunData} data
 * @property {Scope} scope  fresh users and playlists for this case; deleted after it
 * @property {Session} anon
 * @property {import('../fixtures/test-user.js').TestUser} owner
 * @property {import('../fixtures/test-user.js').TestUser} editor
 * @property {import('../fixtures/test-user.js').TestUser} viewer
 * @property {import('../fixtures/test-user.js').TestUser} stranger
 * @property {import('../fixtures/playlist-ref.js').PlaylistRef} plPrivate
 * @property {import('../fixtures/playlist-ref.js').PlaylistRef} plPublic
 * @property {import('../fixtures/playlist-ref.js').PlaylistRef} plShared
 * @property {import('../fixtures/catalog.js').Catalog} catalog
 * @property {string} run      `{run}`
 * @property {string} pw       `{pw}`
 * @property {string} missing  `{missing}`
 * @property {() => Promise<import('../fixtures/test-user.js').TestUser>} admin
 */

const ADMIN_SKIP = 'Set APP_ADMIN_USERNAME and APP_ADMIN_PASSWORD (as in the API .env) to run the admin tests';
const FINDINGS = 'docs/FINDINGS.md';

/** @type {{ id: string, area: string } | undefined} */
let current;

/**
 * One endpoint of §8/§9: a suite named `T-PL-01 POST /playlists`.
 * @param {string} id
 * @param {string} title  `METHOD /path`
 * @param {() => void} body  declares the cases with {@link testCase}
 */
export function endpoint(id, title, body) {
  const area = areaOf(id);
  describe(`${id} ${title}`, () => {
    const previous = current;
    current = { id, area };
    try {
      body();
    } finally {
      current = previous;
    }
  });
}

/**
 * One row of the endpoint's table.
 * @param {string} caseId  `H1`, `N2b`…
 * @param {string} title
 * @param {CaseOptions | ((ctx: CaseContext) => Promise<void>)} options
 * @param {(ctx: CaseContext) => Promise<void>} [fn]
 */
export function testCase(caseId, title, options, fn) {
  if (!current) throw new Error(`testCase(${caseId}) must be inside endpoint()`);
  define(`${current.id}-${caseId}`, title, options, fn);
}

/** One cross-cutting test of §10 (`X-03`). Data-driven ones call it once per data row. */
export function crossCase(id, title, options, fn) {
  define(id, title, options, fn);
}

function define(id, title, options, fn) {
  if (typeof options === 'function') [options, fn] = [{}, options];
  const tags = tagsOf(id, options);
  let skip = options.skip;
  if (!skip && tags.includes('admin') && !settings().hasAdmin) skip = ADMIN_SKIP;
  const timeout = options.timeout ?? (tags.includes('p3') ? 180_000 : 60_000);
  test(`${id} ${title}`, { tags, skip, timeout }, (t) => execute(t, id, options, fn));
}

async function execute(t, id, options, fn) {
  const data = runData();
  await data.refreshTokens();
  const scope = new Scope(data);
  let error;
  const body = async () => {
    try {
      await scope.run(() => fn(context(t, data, scope)));
    } catch (e) {
      error = e;
    } finally {
      await scope.close();
    }
  };
  const lock = options.lock ?? (options.serial ? 'serial' : undefined);
  await (lock ? withLock(data.run, lock, body) : body());
  settle(t, id, options.knownIssue, error);
}

/** @returns {CaseContext} */
function context(t, data, scope) {
  return {
    t,
    data,
    scope,
    anon: Session.anonymous(),
    owner: data.owner,
    editor: data.editor,
    viewer: data.viewer,
    stranger: data.stranger,
    plPrivate: data.plPrivate,
    plPublic: data.plPublic,
    plShared: data.plShared,
    catalog: data.catalog,
    run: data.run,
    pw: data.pw,
    missing: data.missing,
    admin: () => data.admin(),
  };
}

function settle(t, id, knownIssue, error) {
  if (!knownIssue || settings().knownIssues === 'fail') {
    if (error) throw error;
    return;
  }
  if (error) {
    t.todo(`${knownIssue}: known API difference (${FINDINGS})`);
    throw error;
  }
  throw new Error(
    `XPASS(strict) ${id} passes although it is marked as known issue ${knownIssue}. The API (or the design) ` +
      `changed: remove knownIssue from the test and the row from ${FINDINGS}.`,
  );
}
