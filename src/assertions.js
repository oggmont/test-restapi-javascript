/**
 * Checks on response data that ApiResponse's fluent assertions don't cover: order, membership,
 * JWTs, and soft assertions over data-driven rows. All built on node:assert.
 */
import assert from 'node:assert/strict';

/** Accent- and case-insensitive sort key: `Ébano` sorts as `ebano` (the API's collation). */
export function collate(value) {
  return String(value).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** The values at `key` of each item; `key` may be a path: `track.track_id`. */
export function pluck(items, key) {
  return (items ?? []).map((item) => key.split('.').reduce((v, k) => v?.[k], item));
}

/** `values` contains `value` (compared as strings, so IDs match either way). */
export function assertIncludes(values, value, what = 'list') {
  assert.ok(values.map(String).includes(String(value)), `${what} must contain ${value}; it is [${values.join(', ')}]`);
}

export function assertExcludes(values, value, what = 'list') {
  assert.ok(
    !values.map(String).includes(String(value)),
    `${what} must not contain ${value}; it is [${values.join(', ')}]`,
  );
}

/** No value appears twice. */
export function assertDistinct(values, what = 'values') {
  const dupes = values.filter((v, i) => values.indexOf(v) !== i);
  assert.deepEqual(dupes, [], `${what} must be distinct; repeated: [${dupes.join(', ')}]`);
}

/**
 * The values are sorted (text: accent- and case-insensitive); nulls last.
 * @param {unknown[]} values
 * @param {{ descending?: boolean, text?: boolean, what?: string }} [options]
 */
export function assertSorted(values, { descending = false, text = true, what = 'values' } = {}) {
  const present = values.filter((v) => v !== null && v !== undefined);
  const nullsLast = [...present, ...values.filter((v) => v === null || v === undefined)];
  assert.deepEqual(values, nullsLast, `${what}: nulls must come last: ${JSON.stringify(values)}`);
  const keyed = present.map((v) => (text ? collate(v) : v));
  const sorted = [...keyed].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (descending) sorted.reverse();
  assert.deepEqual(
    keyed,
    sorted,
    `${what} must be sorted${descending ? ' descending' : ''}: ${JSON.stringify(values)}`,
  );
}

/**
 * A playlist's entries hold exactly `trackIds` in that order, at positions 1..n without gaps (PLT-12).
 * @param {{ items: { position: number, track: { track_id: number } }[] }} page
 */
export function assertTrackOrder(page, trackIds) {
  assert.deepEqual(pluck(page.items, 'track.track_id'), trackIds, 'track order');
  assertContiguous(page);
}

/** Positions are 1..n with no gaps (PLT-12). */
export function assertContiguous(page) {
  const positions = pluck(page.items, 'position');
  assert.deepEqual(
    positions,
    positions.map((_, i) => i + 1),
    `positions must be 1..n without gaps: [${positions}]`,
  );
}

/** Three dot-separated Base64URL parts. */
export function assertJwt(token) {
  assert.match(String(token), /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/, 'access_token must be a JWT');
}

/** The header and claims of a JWT, without checking the signature. */
export function decodeJwt(token) {
  const [header, claims] = token
    .split('.')
    .slice(0, 2)
    .map((p) => JSON.parse(Buffer.from(p, 'base64url').toString()));
  return { header, claims };
}

/**
 * Soft assertions for data-driven rows: run `check` for every row, then fail once, listing every
 * row that failed (not only the first).
 * @template T
 * @param {T[]} rows
 * @param {(row: T) => Promise<unknown> | unknown} check
 */
export async function checkEach(rows, check) {
  const failures = [];
  for (const row of rows) {
    try {
      await check(row);
    } catch (e) {
      failures.push(`[${typeof row === 'string' ? row : JSON.stringify(row)}] ${e.message}`);
    }
  }
  if (failures.length) assert.fail(`${failures.length} of ${rows.length} rows failed:\n\n${failures.join('\n\n')}`);
}
