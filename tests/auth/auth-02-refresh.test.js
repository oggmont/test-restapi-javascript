// T-AUTH-02 POST /auth/refresh · Auth: – · Covers: AUTH-07, AUTH-15, AUTH-16 · Data: fresh, logged in
import assert from 'node:assert/strict';
import { endpoint, testCase } from '#src/runner/cases.js';

endpoint('T-AUTH-02', 'POST /auth/refresh', () => {
  testCase('H1', 'exchange a refresh token', async ({ scope, anon }) => {
    const fresh = await scope.user();
    const res = (await anon.api.auth.refresh({ refresh_token: fresh.refresh }))
      .expectStatus(200)
      .expectSchema('token-pair')
      .expectHeader('cache-control', 'no-store');
    assert.notEqual(res.json.refresh_token, fresh.refresh, 'the refresh token must rotate');
  });

  testCase('H2', 'the new access token works', async ({ scope, anon }) => {
    const fresh = await scope.user();
    const { access_token } = (await anon.api.auth.refresh({ refresh_token: fresh.refresh })).expectStatus(200).json;
    (await anon.api.account.me({ token: access_token })).expectStatus(200);
  });

  testCase('I1', 'reuse of a used token revokes the family', async ({ scope, anon }) => {
    const fresh = await scope.user();
    const rotated = (await anon.api.auth.refresh({ refresh_token: fresh.refresh })).expectStatus(200).json;
    (await anon.api.auth.refresh({ refresh_token: fresh.refresh })).expectError(401, 'invalid_grant');
    (await anon.api.auth.refresh({ refresh_token: rotated.refresh_token })).expectError(401, 'invalid_grant');
  });

  testCase('I2', 'unknown token', async ({ anon }) => {
    (await anon.api.auth.refresh({ refresh_token: 'abc' })).expectError(401, 'invalid_grant');
  });

  testCase('I3', 'an access token instead of a refresh token', { knownIssue: 'F-02' }, async ({ scope, anon }) => {
    const fresh = await scope.user();
    (await anon.api.auth.refresh({ refresh_token: fresh.token })).expectError(401, 'invalid_grant');
  });

  testCase('I4', 'token after logout', async ({ scope, anon }) => {
    const fresh = await scope.user();
    (await anon.api.auth.logout({ refresh_token: fresh.refresh })).expectStatus(204);
    (await anon.api.auth.refresh({ refresh_token: fresh.refresh })).expectError(401, 'invalid_grant');
  });

  testCase('I5', 'malformed JSON', async ({ anon }) => {
    (await anon.api.auth.refresh(undefined, { raw: '{"refresh_token": ' })).expectError(400, 'bad_request');
  });

  testCase('E1', 'empty object', async ({ anon }) => {
    (await anon.api.auth.refresh({})).expectInvalid('refresh_token');
  });

  testCase('E2', 'blank token', async ({ anon }) => {
    (await anon.api.auth.refresh({ refresh_token: '' })).expectError(422, 'validation_failed');
  });

  testCase('E3', 'no body', async ({ anon }) => {
    (await anon.api.auth.refresh(undefined, { noBody: true })).expectError(400, 'bad_request');
  });
});
