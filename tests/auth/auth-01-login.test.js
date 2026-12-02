// T-AUTH-01 POST /auth/login · Auth: – · Covers: AUTH-06, AUTH-09, AUTH-10, AUTH-11, AUTH-17 · Data: fresh
import assert from 'node:assert/strict';
import { assertJwt, decodeJwt } from '#src/assertions.js';
import { ACCESS_TTL_S, REFRESH_TTL_S } from '#src/fixtures/constants.js';
import { endpoint, testCase } from '#src/runner/cases.js';

endpoint('T-AUTH-01', 'POST /auth/login', () => {
  testCase('H1', 'log in with the username', async ({ scope, anon, pw }) => {
    const fresh = await scope.user();
    const res = await anon.api.auth.login({ username: fresh.username, password: pw });
    res
      .expectStatus(200)
      .expectSchema('token-pair')
      .expectHeader('cache-control', 'no-store')
      .expectHeader('pragma', 'no-cache');
    assertJwt(res.json.access_token);
    assert.equal(res.json.token_type, 'Bearer');
    assert.equal(res.json.expires_in, ACCESS_TTL_S);
    assert.ok(res.json.refresh_token, 'refresh_token must not be empty');
  });

  // The design's H1 also names refresh_expires_in; it is checked on its own so F-01 fails one case.
  testCase(
    'H1b',
    "the refresh token's lifetime is refresh_expires_in, 14 days",
    { knownIssue: 'F-01' },
    async (ctx) => {
      const fresh = await ctx.scope.user();
      const res = await ctx.anon.api.auth.login({ username: fresh.username, password: ctx.pw });
      res.expectStatus(200);
      assert.equal(res.json.refresh_expires_in, REFRESH_TTL_S, 'refresh_expires_in');
    },
  );

  testCase('H2', 'log in with the email', async ({ scope, anon, pw }) => {
    const fresh = await scope.user();
    (await anon.api.auth.login({ username: fresh.email, password: pw })).expectStatus(200).expectSchema('token-pair');
  });

  testCase('H3', 'the access token works', async ({ scope, anon, pw }) => {
    const fresh = await scope.user();
    const { access_token } = (await anon.api.auth.login({ username: fresh.username, password: pw })).json;
    const me = (await anon.api.account.me({ token: access_token })).expectStatus(200);
    assert.equal(me.json.username, fresh.username);
  });

  testCase('H4', 'JWT claims', { p3: true }, async ({ scope, anon, pw }) => {
    const fresh = await scope.user();
    const { access_token } = (await anon.api.auth.login({ username: fresh.username, password: pw })).json;
    const { header, claims } = decodeJwt(access_token);
    assert.equal(header.alg, 'HS256');
    for (const claim of ['sub', 'iss', 'aud', 'iat', 'nbf', 'exp', 'jti']) assert.ok(claim in claims, `claim ${claim}`);
    assert.equal(claims.exp - claims.iat, ACCESS_TTL_S, 'exp − iat');
    assert.equal(claims.preferred_username, fresh.username);
  });

  testCase('I1', 'wrong password', async ({ scope, anon, run }) => {
    const fresh = await scope.user();
    (await anon.api.auth.login({ username: fresh.username, password: `wrong-${run}` })).expectError(
      401,
      'invalid_credentials',
    );
  });

  testCase('I2', 'unknown user: the same answer as a wrong password', async ({ scope, anon, pw, run, missing }) => {
    const fresh = await scope.user();
    const unknown = (await anon.api.auth.login({ username: missing, password: pw })).expectError(
      401,
      'invalid_credentials',
    );
    const wrong = await anon.api.auth.login({ username: fresh.username, password: `wrong-${run}` });
    assert.deepEqual(unknown.json, wrong.json, 'an unknown user must not be told apart from a wrong password');
  });

  testCase('I3', 'malformed JSON', async ({ anon }) => {
    (await anon.api.auth.login(undefined, { raw: '{"username": ' })).expectError(400, 'bad_request');
  });

  testCase('E1', 'empty object', async ({ anon }) => {
    (await anon.api.auth.login({})).expectInvalid(['username', 'password']);
  });

  testCase('E2', 'blank strings', async ({ anon }) => {
    (await anon.api.auth.login({ username: '', password: '  ' })).expectError(422, 'validation_failed');
  });

  testCase('E3', 'no body', async ({ anon }) => {
    (await anon.api.auth.login(undefined, { noBody: true })).expectError(400, 'bad_request');
  });
});
