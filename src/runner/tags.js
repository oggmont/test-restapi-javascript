/**
 * Tags of API-Test-Design.md §7, derived from the case ID so tests only state what the ID can't
 * tell. `T-PL-01-H1` → `playlists`, `happy`, `p1`; `T-PLT-03-L1` → `tracks`, `limit`, `p3`.
 * They become node:test tags, selected with `--experimental-test-tag-filter` (`TAGS=` in make).
 */

/** The area of each endpoint ID prefix (§7, "the area in lower case"). */
export const AREAS = Object.freeze({
  AUTH: 'auth',
  ACC: 'account',
  USR: 'users',
  PL: 'playlists',
  PLT: 'tracks',
  COL: 'collaborators',
  LIB: 'library',
  FOL: 'follows',
  CAT: 'catalog',
  SRC: 'search',
  REF: 'reference',
  ADM: 'admin',
  ADMU: 'admin',
  X: 'cross',
});

/** The category of each case letter (§5). */
export const CATEGORIES = Object.freeze({
  H: 'happy',
  U: 'unauth',
  I: 'invalid',
  E: 'empty',
  N: 'notfound',
  F: 'forbidden',
  P: 'precondition',
  C: 'conflict',
  L: 'limit',
});

/** Allure severity of each priority. */
export const SEVERITY = Object.freeze({ p1: 'critical', p2: 'normal', p3: 'minor' });

export const ENDPOINT_ID = /^T-([A-Z]+)-\d+$/;
export const CASE_ID = /^(?:(?<endpoint>T-[A-Z]+-\d+)-(?<letter>[A-Z])(?<num>\d+)[a-z]?|(?<cross>X-\d+)[a-z]?)\b/;

/** `T-PL-01` → `playlists`; `X-03` → `cross`. */
export function areaOf(endpointId) {
  if (/^X-\d+/.test(endpointId)) return AREAS.X;
  const prefix = endpointId.match(ENDPOINT_ID)?.[1];
  const area = prefix && AREAS[prefix];
  if (!area) throw new Error(`Unknown endpoint ID ${endpointId}`);
  return area;
}

/**
 * The tags of one case.
 * @param {string} caseId  `T-PL-01-H1`, `T-PL-01-N1b`, `X-08`
 * @param {{ p3?: boolean, serial?: boolean, knownIssue?: string }} [options]
 */
export function tagsOf(caseId, { p3 = false, serial = false, knownIssue } = {}) {
  const m = caseId.match(CASE_ID);
  if (!m) throw new Error(`Not a case ID: ${caseId} (expected T-<AREA>-<NN>-<letter><n> or X-<NN>)`);
  const tags = [];
  if (m.groups.cross) {
    tags.push(AREAS.X, p3 ? 'p3' : 'p2');
  } else {
    const { endpoint, letter, num } = m.groups;
    const category = CATEGORIES[letter];
    if (!category) throw new Error(`${caseId}: unknown category letter ${letter}`);
    const priority = p3 || letter === 'L' ? 'p3' : letter === 'H' && num === '1' ? 'p1' : 'p2';
    tags.push(areaOf(endpoint), category, priority);
  }
  if (serial) tags.push('serial');
  if (knownIssue) tags.push('known-issue', knownIssue);
  return tags;
}
