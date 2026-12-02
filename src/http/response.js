/**
 * One HTTP exchange: the request that was sent and the response that came back, with fluent
 * assertions for the checks every test makes (status, error code, schema, headers, paging).
 *
 *   (await owner.api.playlists.create({ name })).expectStatus(201).expectSchema('playlist-detail');
 *
 * Assertion messages always name the request and show the response body, so a failure in the
 * report says what was sent and what came back without rerunning anything.
 */
import assert from 'node:assert/strict';
import { schemaErrors } from '../contract/schemas.js';

const SECRET_KEYS = /"(password|current_password|new_password|refresh_token|access_token)"\s*:\s*"[^"]*"/g;

/**
 * @typedef {object} SentRequest
 * @property {string} method
 * @property {string} url
 * @property {Record<string, string>} headers  Authorization is redacted
 * @property {string | undefined} body          secrets are redacted
 */

export class ApiResponse {
  /** @type {unknown} */
  #json;
  #parsed = false;

  /**
   * @param {object} init
   * @param {SentRequest} init.request
   * @param {number} init.status
   * @param {Headers} init.headers
   * @param {string} init.text
   * @param {number} init.durationMs
   */
  constructor({ request, status, headers, text, durationMs }) {
    this.request = request;
    this.status = status;
    this.headers = headers;
    this.text = text;
    this.durationMs = durationMs;
  }

  /** The parsed JSON body (`undefined` when there is no body). Fails the test on invalid JSON. */
  get json() {
    if (!this.#parsed) {
      this.#parsed = true;
      if (this.text) {
        try {
          this.#json = JSON.parse(this.text);
        } catch {
          assert.fail(`${this.describe()}: expected a JSON body, got: ${this.snippet(300)}`);
        }
      }
    }
    return /** @type {any} */ (this.#json);
  }

  /** `json.error.code` of an error response. */
  get errorCode() {
    return this.json?.error?.code;
  }

  /** `json.error.details[].field`. */
  get errorFields() {
    return (this.json?.error?.details ?? []).map((d) => d.field);
  }

  /** @param {string} name */
  header(name) {
    return this.headers.get(name);
  }

  get etag() {
    return this.headers.get('etag');
  }

  /** `POST http://localhost:8081/api/v1/playlists → 201` */
  describe() {
    return `${this.request.method} ${this.request.url} → ${this.status}`;
  }

  snippet(max = 1500) {
    const text = this.text || '(no body)';
    return text.length > max ? `${text.slice(0, max)}…` : text;
  }

  /** The exchange as text: for failure messages and the report. */
  transcript() {
    const sent = this.request.body ? `\n${this.request.body.replace(SECRET_KEYS, '"$1":"***"')}` : '';
    return `${this.request.method} ${this.request.url}${sent}\n→ ${this.status} (${Math.round(this.durationMs)} ms)\n${this.snippet()}`;
  }

  #fail(message) {
    assert.fail(`${message}\n--- exchange ---\n${this.transcript()}`);
  }

  // ------------------------------------------------------------------------------- assertions

  /** The status is one of `codes`. */
  expectStatus(...codes) {
    if (!codes.includes(this.status)) this.#fail(`Expected status ${codes.join(' or ')}, got ${this.status}`);
    return this;
  }

  /**
   * An error: the status, then `error.code`, then the fields named in `error.details` (§3 rule 5).
   * The envelope itself is checked on every response by the client. Never asserts `message`.
   * @param {number} status
   * @param {string} [code]
   * @param {{ fields?: string[] }} [options]
   */
  expectError(status, code, { fields } = {}) {
    this.expectStatus(status);
    const envelope = schemaErrors('error', this.json);
    if (envelope.length) this.#fail(`Error envelope broken:\n  - ${envelope.join('\n  - ')}`);
    if (code !== undefined && this.errorCode !== code) {
      this.#fail(`Expected error.code ${code}, got ${this.errorCode}`);
    }
    for (const field of fields ?? []) {
      // `track_ids` also matches `track_ids[0]` and `track_ids.x`
      if (!this.errorFields.some((f) => f === field || f.startsWith(`${field}[`) || f.startsWith(`${field}.`))) {
        this.#fail(`Expected error.details to name field ${field}; it names [${this.errorFields.join(', ')}]`);
      }
    }
    return this;
  }

  /** `422 validation_failed` naming `fields` (I3, E2…). Pass `code` when the design names another. */
  expectInvalid(fields = [], code = 'validation_failed') {
    return this.expectError(422, code, { fields: [fields].flat() });
  }

  /** The body matches `src/contract/schemas/<name>.json`. */
  expectSchema(name) {
    const errors = schemaErrors(name, this.json);
    if (errors.length) this.#fail(`Body doesn't match schema ${name}:\n  - ${errors.slice(0, 25).join('\n  - ')}`);
    return this;
  }

  /**
   * @param {string} name
   * @param {string | RegExp} expected exact value or pattern
   */
  expectHeader(name, expected) {
    const value = this.headers.get(name);
    const ok = expected instanceof RegExp ? value !== null && expected.test(value) : value === expected;
    if (!ok)
      this.#fail(`Expected header ${name} ${expected instanceof RegExp ? 'matching ' : '= '}${expected}, got ${value}`);
    return this;
  }

  /** The header is present and contains `part` (case-insensitive). */
  expectHeaderContains(name, part) {
    const value = this.headers.get(name) ?? '';
    if (!value.toLowerCase().includes(String(part).toLowerCase())) {
      this.#fail(`Expected header ${name} to contain ${part}, got ${value || '(none)'}`);
    }
    return this;
  }

  expectNoHeader(name) {
    const value = this.headers.get(name);
    if (value !== null) this.#fail(`Expected no ${name} header, got ${value}`);
    return this;
  }

  /** A strong, quoted version: `"12"` (§6). */
  expectEtag() {
    return this.expectHeader('etag', /^"\d+"$/);
  }

  /** After a write the playlist's `ETag` differs from the one sent (§6, PL-26: never computed). */
  expectNewEtag(previous) {
    this.expectEtag();
    if (this.etag === previous) this.#fail(`Expected a new ETag after the write, got the same ${previous}`);
    return this;
  }

  /** `Location` ends with `suffix` (or matches a pattern), e.g. `/api/v1/playlists/42`. */
  expectLocation(expected) {
    const value = this.headers.get('location') ?? '';
    const ok = expected instanceof RegExp ? expected.test(value) : value.endsWith(expected);
    if (!ok) this.#fail(`Expected Location ${expected}, got ${value || '(none)'}`);
    return this;
  }

  /**
   * A paged list (§6): `items` is an array, `limit`/`offset` echo the request, `total` ≥ items,
   * items ≤ limit.
   */
  expectPaged(limit = 20, offset = 0) {
    const body = this.json;
    const problems = [];
    if (!Array.isArray(body?.items)) problems.push('items must be an array');
    if (body?.limit !== limit) problems.push(`limit must be ${limit}, is ${body?.limit}`);
    if (body?.offset !== offset) problems.push(`offset must be ${offset}, is ${body?.offset}`);
    if (!Number.isInteger(body?.total)) problems.push('total must be an integer');
    else if (Array.isArray(body.items) && body.total < body.items.length) problems.push('total must be ≥ len(items)');
    if (Array.isArray(body?.items) && body.items.length > limit) problems.push('len(items) must be ≤ limit');
    if (problems.length) this.#fail(`Not a valid page: ${problems.join('; ')}`);
    return this;
  }

  /** `200`, `items` `[]` and (where the list has one) `total` 0. */
  expectEmptyPage() {
    this.expectStatus(200);
    const body = this.json;
    if (!Array.isArray(body?.items) || body.items.length !== 0) this.#fail('Expected items to be []');
    if ('total' in body && body.total !== 0) this.#fail(`Expected total 0, got ${body.total}`);
    return this;
  }

  /** Throw unless `check(json)` holds: a one-off assertion that still shows the exchange. */
  expectThat(description, check) {
    let ok;
    try {
      ok = check(this.json);
    } catch (e) {
      this.#fail(`${description}: ${e.message}`);
    }
    if (ok === false) this.#fail(description);
    return this;
  }
}
