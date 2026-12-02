/**
 * The rules every response follows (API-Test-Design.md §6 and X-12). The HTTP client checks them
 * on every response the suite receives, from tests and fixtures alike, so no test repeats them:
 *
 * - a body is `application/json`; a `204` has none;
 * - every `4xx`/`5xx` body is the error envelope (`schemas/error.json`);
 * - no body contains `password`, `password_hash` or `auth_subject`;
 * - `*_at` timestamps are ISO 8601 UTC (GEN-05) and `duration` is `[h:]m:ss` (GEN-07);
 * - an `ETag` is a strong, quoted integer version.
 *
 * A violation fails the test that sent the request.
 */
import { schemaErrors } from './schemas.js';

export const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
export const DURATION = /^(\d+:)?\d{1,2}:\d{2}$/;
export const ETAG = /^"\d+"$/;
export const SECRET_FIELDS = new Set(['password', 'password_hash', 'auth_subject']);
/** 406 means the client refused JSON, so the server can't send the envelope. */
const NO_ENVELOPE = new Set([406]);

export class ContractViolation extends Error {
  name = 'ContractViolation';
}

/**
 * Every broken rule of one response.
 * @param {number} status
 * @param {Headers} headers
 * @param {string} text the body as received
 * @returns {string[]}
 */
export function violations(status, headers, text) {
  const found = [];
  const etag = headers.get('etag');
  if (etag !== null && !ETAG.test(etag)) found.push(`ETag must match "<integer>" but was ${etag}`);
  if (status === 204) {
    if (text) found.push('204 must have no body');
    return found;
  }
  if (NO_ENVELOPE.has(status)) return found;
  if (!text) {
    if (status >= 400) found.push('an error must have the error envelope as its body, but it had no body');
    return found;
  }
  const contentType = headers.get('content-type') ?? '';
  if (!contentType.startsWith('application/json')) {
    found.push(`Content-Type must be application/json but was ${contentType || '(none)'}`);
    return found;
  }
  let tree;
  try {
    tree = JSON.parse(text);
  } catch (e) {
    found.push(`body is not valid JSON: ${e.message}`);
    return found;
  }
  if (status >= 400) found.push(...schemaErrors('error', tree).map((e) => `error envelope: ${e}`));
  walk(tree, '$', found);
  return found;
}

function walk(node, path, found) {
  if (Array.isArray(node)) {
    node.forEach((item, i) => walk(item, `${path}[${i}]`, found));
  } else if (node && typeof node === 'object') {
    for (const [name, value] of Object.entries(node)) {
      const child = `${path}.${name}`;
      if (SECRET_FIELDS.has(name)) found.push(`secret field must never be sent: ${child}`);
      if (name.endsWith('_at') && typeof value === 'string' && !TIMESTAMP.test(value)) {
        found.push(`timestamp must be ISO 8601 UTC (GEN-05): ${child} = ${JSON.stringify(value)}`);
      }
      if (name === 'duration' && typeof value === 'string' && !DURATION.test(value)) {
        found.push(`duration must be [h:]m:ss (GEN-07): ${child} = ${JSON.stringify(value)}`);
      }
      walk(value, child, found);
    }
  }
}

/**
 * Throw a {@link ContractViolation} listing every broken rule of `response`.
 * @param {import('../http/response.js').ApiResponse} response
 */
export function checkContract(response) {
  const found = violations(response.status, response.headers, response.text);
  if (found.length) {
    throw new ContractViolation(
      `Contract invariant broken by ${response.describe()}:\n  - ${found.join('\n  - ')}\n` +
        `Body: ${response.snippet()}`,
    );
  }
}
