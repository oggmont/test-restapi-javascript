// T-ACC-05 PUT /me/password · Auth: ✓ · Covers: AUTH-20, AUTH-21 · Data: fresh, logged in twice
// The scope sees the 204 and tries the new password too when it deletes the user.
import { endpoint, testCase } from '#src/runner/cases.js';

endpoint('T-ACC-05', 'PUT /me/password', () => {
  testCase('H1', 'change the password', async ({ scope, anon, pw, run }) => {
    const fresh = await scope.user();
    const next = `New-pass-${run}`;
    (await fresh.api.account.changePassword({ current_password: pw, new_password: next })).expectStatus(204);
    (await anon.api.auth.login({ username: fresh.username, password: next })).expectStatus(200);
    (await anon.api.auth.login({ username: fresh.username, password: pw })).expectError(401, 'invalid_credentials');
  });

  testCase('H2', 'other sessions are signed out', async ({ scope, anon, pw, run }) => {
    const fresh = await scope.user();
    const other = await fresh.newSession();
    (await fresh.api.account.changePassword({ current_password: pw, new_password: `New-pass-${run}` })).expectStatus(
      204,
    );
    (await anon.api.auth.refresh({ refresh_token: other.refresh_token })).expectError(401, 'invalid_grant');
  });

  testCase('I1', 'wrong current password', async ({ scope, run }) => {
    const fresh = await scope.user();
    const body = { current_password: `wrong-${run}`, new_password: `New-pass-${run}` };
    (await fresh.api.account.changePassword(body)).expectError(422, 'wrong_password');
  });

  testCase('I2', 'new password too short', async ({ scope, pw }) => {
    const fresh = await scope.user();
    const body = { current_password: pw, new_password: 'Short-1' };
    (await fresh.api.account.changePassword(body)).expectError(422, undefined, { fields: ['new_password'] });
  });

  testCase('I3', 'malformed JSON', async ({ scope }) => {
    const fresh = await scope.user();
    (await fresh.api.account.changePassword(undefined, { raw: '{"current_password": ' })).expectError(
      400,
      'bad_request',
    );
  });

  testCase('E1', 'empty object', async ({ scope }) => {
    const fresh = await scope.user();
    (await fresh.api.account.changePassword({})).expectInvalid(['current_password', 'new_password']);
  });

  testCase('E2', 'no body', async ({ scope }) => {
    const fresh = await scope.user();
    (await fresh.api.account.changePassword(undefined, { noBody: true })).expectError(400, 'bad_request');
  });

  testCase('U1', 'no token', async ({ anon, pw, run }) => {
    (await anon.api.account.changePassword({ current_password: pw, new_password: `New-pass-${run}` })).expectError(
      401,
      'unauthorized',
    );
  });
});
