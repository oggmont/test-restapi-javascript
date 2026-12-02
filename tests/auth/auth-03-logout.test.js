// T-AUTH-03 POST /auth/logout · Auth: – · Covers: AUTH-08 · Data: fresh, logged in
import { endpoint, testCase } from '#src/runner/cases.js';

endpoint('T-AUTH-03', 'POST /auth/logout', () => {
  testCase('H1', 'end a session', async ({ scope, anon }) => {
    const fresh = await scope.user();
    (await anon.api.auth.logout({ refresh_token: fresh.refresh })).expectStatus(204);
    (await anon.api.auth.refresh({ refresh_token: fresh.refresh })).expectError(401, 'invalid_grant');
  });

  testCase('H2', 'unknown token is ignored', async ({ anon }) => {
    (await anon.api.auth.logout({ refresh_token: 'abc' })).expectStatus(204);
  });

  testCase('H3', 'the access token still works until it expires', { p3: true }, async ({ scope, anon }) => {
    const fresh = await scope.user();
    (await anon.api.auth.logout({ refresh_token: fresh.refresh })).expectStatus(204);
    (await fresh.api.account.me()).expectStatus(200); // access tokens are stateless
  });

  testCase('I1', 'malformed JSON', async ({ anon }) => {
    (await anon.api.auth.logout(undefined, { raw: '{"refresh_token": ' })).expectError(400, 'bad_request');
  });

  testCase('E1', 'empty object', async ({ anon }) => {
    (await anon.api.auth.logout({})).expectInvalid('refresh_token');
  });

  testCase('E2', 'no body', async ({ anon }) => {
    (await anon.api.auth.logout(undefined, { noBody: true })).expectError(400, 'bad_request');
  });
});
