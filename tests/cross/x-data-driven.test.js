// X-01, X-02, X-08, X-09: the data-driven cross-cutting tests (API-Test-Design.md §10).
// One test per data row, so the report shows exactly which endpoint or list differs.
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { describe } from 'node:test';
import { settings } from '#src/config.js';
import { BAD_TOKEN, tamper } from '#src/fixtures/constants.js';
import { crossCase } from '#src/runner/cases.js';
import { PAGED_LISTS, PROTECTED, PUBLIC } from '#src/runner/inventory.js';

/** `401 invalid_token`, with `WWW-Authenticate` naming it. */
const expectInvalidToken = (res) =>
  res.expectError(401, 'invalid_token').expectHeaderContains('www-authenticate', 'invalid_token');

const send = (session, endpoint, token) => session.request(endpoint.method, endpoint.path, { token });

describe('X-01 bad tokens on every protected endpoint', () => {
  for (const endpoint of PROTECTED) {
    const name = `${endpoint.id} ${endpoint.method} ${endpoint.path}`;
    crossCase('X-01', `U2 not-a-jwt · ${name}`, async ({ anon }) => {
      expectInvalidToken(await send(anon, endpoint, BAD_TOKEN));
    });
    crossCase('X-01', `U3 tampered token · ${name}`, async ({ anon, owner }) => {
      expectInvalidToken(await send(anon, endpoint, tamper(owner.token)));
    });
  }
});

describe('X-02 a bad token on public endpoints (Q-T-08, closed)', () => {
  for (const endpoint of PUBLIC) {
    crossCase('X-02', `U2 not-a-jwt · ${endpoint.id} ${endpoint.method} ${endpoint.path}`, async ({ anon }) => {
      expectInvalidToken(await send(anon, endpoint, BAD_TOKEN));
    });
  }
});

describe('X-08 paging rules on every paged list', () => {
  const fetchPage = (ctx, list, query) => {
    const path = list.path(ctx.data);
    const session = list.caller ? ctx[list.caller] : ctx.anon;
    return session.request('GET', query ? `${path}${path.includes('?') ? '&' : '?'}${query}` : path);
  };

  for (const list of PAGED_LISTS) {
    crossCase('X-08', `defaults limit 20, offset 0 · ${list.name}`, async (ctx) => {
      (await fetchPage(ctx, list, '')).expectStatus(200).expectPaged(20, 0);
    });
    crossCase('X-08', `limit=100 is accepted · ${list.name}`, async (ctx) => {
      (await fetchPage(ctx, list, 'limit=100')).expectStatus(200).expectPaged(100, 0);
    });
    for (const query of ['limit=0', 'limit=101', 'offset=-1']) {
      crossCase('X-08', `${query} → 422 · ${list.name}`, async (ctx) => {
        (await fetchPage(ctx, list, query)).expectError(422, 'validation_failed');
      });
    }
    crossCase('X-08', `limit=abc → 400 · ${list.name}`, { knownIssue: 'F-03' }, async (ctx) => {
      (await fetchPage(ctx, list, 'limit=abc')).expectError(400);
    });
  }
});

/** `30s`, `1m`, `2h` → seconds. */
function seconds(ttl) {
  const m = /^(\d+)\s*([smh]?)$/.exec(ttl.trim());
  if (!m) throw new Error(`APP_JWT_ACCESS_TOKEN_TTL=${ttl}: use 30s, 1m or 2h`);
  return Number(m[1]) * { '': 1, s: 1, m: 60, h: 3600 }[m[2]];
}

const ttl = settings().accessTokenTtl;
const x09Skip = !ttl
  ? 'Set APP_JWT_ACCESS_TOKEN_TTL (shorter than 15m) here and in the API to run X-09'
  : seconds(ttl) > 300
    ? `APP_JWT_ACCESS_TOKEN_TTL=${ttl} is too long to wait for`
    : undefined;

crossCase(
  'X-09',
  'an expired access token (U5)',
  { p3: true, skip: x09Skip, timeout: 400_000 },
  async ({ scope, anon }) => {
    const fresh = await scope.user();
    const token = fresh.token;
    await sleep((seconds(ttl) + 5) * 1000);
    const res = await anon.api.account.me({ token });
    assert.equal(res.status, 401, res.transcript());
    res.expectError(401, 'invalid_token');
  },
);
