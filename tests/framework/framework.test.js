// The framework's own self-tests: no API needed (make framework, the pipeline's first step).
// They pin the guarantees the API tests rely on: the dev-only guard, the contract checks, the
// schemas, the tags derived from case IDs, the ledger and the assertion helpers.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { assertSorted, checkEach, collate, decodeJwt } from '#src/assertions.js';
import { NotDevError, Settings, assertDev } from '#src/config.js';
import { violations } from '#src/contract/invariants.js';
import { compileAll, names, schemaErrors } from '#src/contract/schemas.js';
import { tamper, text } from '#src/fixtures/constants.js';
import { Ledger } from '#src/fixtures/ledger.js';
import { ENDPOINTS, PROTECTED, PUBLIC } from '#src/runner/inventory.js';
import { tagsOf } from '#src/runner/tags.js';

const FRAMEWORK = { tags: ['framework'] };
const json = (body, extra = {}) => new Headers({ 'content-type': 'application/json', ...extra });

describe('dev-only guard (API-Test-Design.md §2)', FRAMEWORK, () => {
  test('accepts the local hosts', () => {
    for (const url of [
      'http://localhost:8081/api/v1',
      'http://127.0.0.1:8081/api/v1',
      'http://[::1]:8081/api/v1',
      'http://host.docker.internal:8081/api/v1',
    ]) {
      assert.doesNotThrow(() => assertDev(url), url);
    }
  });

  test('refuses prod and anything else', () => {
    for (const url of [
      'https://api-spring-music-xyz-uc.a.run.app/api/v1',
      'https://runlist.example.com/api/v1',
      'http://localhost.evil.example/api/v1',
      'ftp://localhost/api/v1',
      'not a url',
    ]) {
      assert.throws(() => assertDev(url), NotDevError, url);
    }
  });

  test('Settings refuses a prod BASE_URL and never prints the admin password', () => {
    assert.throws(() => new Settings({ BASE_URL: 'https://x.a.run.app/api/v1' }), NotDevError);
    const s = new Settings({ APP_ADMIN_USERNAME: 'admin', APP_ADMIN_PASSWORD: 's3cret-value' });
    assert.equal(s.hasAdmin, true);
    assert.ok(!JSON.stringify(s).includes('s3cret'), 'JSON');
    assert.ok(!String(s).includes('s3cret'), 'toString');
    assert.equal(s.baseUrl, 'http://localhost:8081/api/v1');
  });
});

describe('contract invariants (§6, X-12)', FRAMEWORK, () => {
  test('a valid response passes', () => {
    const body = JSON.stringify({ created_at: '2026-01-02T03:04:05.123Z', duration: '4:20' });
    assert.deepEqual(violations(200, json(body, { etag: '"3"' }), body), []);
  });

  test('every broken rule is reported', () => {
    const body = JSON.stringify({ password: 'x', updated_at: '2026-01-02 03:04', duration: '260s' });
    const found = violations(200, json(body, { etag: 'W/"3"' }), body);
    assert.equal(found.length, 4, found.join('\n'));
  });

  test('errors need the envelope; 204 has no body; 406 is exempt', () => {
    assert.equal(violations(404, json(), '{"message":"nope"}').length, 1);
    assert.equal(violations(401, new Headers(), '').length, 1);
    assert.equal(violations(204, new Headers(), 'x').length, 1);
    assert.deepEqual(violations(406, new Headers(), ''), []);
    assert.equal(violations(200, new Headers({ 'content-type': 'text/plain' }), 'hi').length, 1);
  });
});

describe('JSON Schemas', FRAMEWORK, () => {
  test('every schema compiles', () => {
    assert.equal(compileAll(), names().length);
    assert.ok(names().length >= 44);
  });

  test('the error envelope', () => {
    assert.deepEqual(schemaErrors('error', { error: { code: 'not_found', message: 'No.' } }), []);
    assert.equal(schemaErrors('error', { error: { code: 'Not Found', message: '' } }).length, 2);
  });
});

describe('tags from case IDs (§7)', FRAMEWORK, () => {
  test('area, category and priority', () => {
    assert.deepEqual(tagsOf('T-PL-01-H1'), ['playlists', 'happy', 'p1']);
    assert.deepEqual(tagsOf('T-PL-01-H2'), ['playlists', 'happy', 'p2']);
    assert.deepEqual(tagsOf('T-PLT-03-L1'), ['tracks', 'limit', 'p3']);
    assert.deepEqual(tagsOf('T-PL-02-N2b'), ['playlists', 'notfound', 'p2']);
    assert.deepEqual(tagsOf('T-ADMU-01-F1'), ['admin', 'forbidden', 'p2']);
    assert.deepEqual(tagsOf('X-11b', { p3: true }), ['cross', 'p3']);
  });

  test('options add serial and the known issue', () => {
    assert.deepEqual(tagsOf('T-ACC-04-H2', { serial: true }), ['account', 'happy', 'p2', 'serial']);
    assert.deepEqual(tagsOf('T-AUTH-02-I3', { knownIssue: 'F-02' }), ['auth', 'invalid', 'p2', 'known-issue', 'F-02']);
  });

  test('a bad ID fails loudly', () => {
    assert.throws(() => tagsOf('PL-01-H1'));
    assert.throws(() => tagsOf('T-XYZ-01-H1'));
    assert.throws(() => tagsOf('T-PL-01-Z1'));
  });
});

describe('inventory (§8)', FRAMEWORK, () => {
  test('74 endpoints, unique IDs, split into protected and public', () => {
    assert.equal(ENDPOINTS.length, 74);
    assert.equal(new Set(ENDPOINTS.map((e) => e.id)).size, 74);
    assert.equal(PROTECTED.length + PUBLIC.length, 74);
  });
});

describe('ledger of accounts', FRAMEWORK, () => {
  test('lists what was created and not deleted, with every password', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ledger-'));
    try {
      const ledger = new Ledger(join(dir, 'run.jsonl'));
      ledger.created('ta.one', ['p1']);
      ledger.created('ta.two', ['p1']);
      ledger.password('ta.two', 'p2');
      ledger.deleted('ta.one');
      assert.deepEqual(ledger.open(), [{ username: 'ta.two', passwords: ['p1', 'p2'] }]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('helpers', FRAMEWORK, () => {
  test('collation is accent- and case-insensitive', () => {
    assert.equal(collate('Ébano'), 'ebano');
    assert.doesNotThrow(() => assertSorted(['alpha', 'Beta', 'Ébano']));
    assert.throws(() => assertSorted(['Beta', 'alpha']));
    assert.doesNotThrow(() => assertSorted([3, 2, null], { descending: true, text: false }));
  });

  test('checkEach reports every failing row', async () => {
    await assert.rejects(
      checkEach([1, 2, 3], (n) => assert.ok(n === 2)),
      (e) => e.message.startsWith('2 of 3 rows failed'),
    );
  });

  test('text and tokens', () => {
    assert.equal(Buffer.byteLength(text.e(37)), 74);
    assert.equal(text.ids(3), '1,2,3');
    const token = 'aaa.bbb.cccABCD';
    assert.notEqual(tamper(token), token);
    assert.equal(tamper(token).length, token.length);
    const jwt = ['{"alg":"HS256"}', '{"sub":"1"}'].map((p) => Buffer.from(p).toString('base64url')).join('.') + '.sig';
    assert.deepEqual(decodeJwt(jwt), { header: { alg: 'HS256' }, claims: { sub: '1' } });
  });
});
