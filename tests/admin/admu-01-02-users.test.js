// T-ADMU-01 PUT /admin/users/{username}/role · T-ADMU-02 PUT /admin/users/{username}/password
// Auth: admin · Covers: ADMU-01 to ADMU-05, AUTH-12, ROLE-02 · Data: fresh · Tag `admin` (opt-in)
// The fresh users are deleted after each case; their role or password changes go with them.
import assert from 'node:assert/strict';
import { checkEach } from '#src/assertions.js';
import { endpoint, testCase } from '#src/runner/cases.js';

endpoint('T-ADMU-01', 'PUT /admin/users/{username}/role', () => {
  testCase('H1', 'promote to curator: the existing token can write the catalog', async ({ scope, admin, run }) => {
    const fresh = await scope.user();
    const body = (await (await admin()).api.admin.setRole(fresh.username, { role: 'curator' }))
      .expectStatus(200)
      .expectSchema('role-change').json;
    assert.deepEqual(body, { user_id: fresh.userId, username: fresh.username, role: 'curator' });
    (await fresh.api.admin.createArtist({ name: `Promoted ${run}`, artist_type: 'group' })).expectStatus(201);
  });

  testCase('H2', 'back to listener', async ({ scope, admin, run }) => {
    const fresh = await scope.user();
    const api = (await admin()).api.admin;
    (await api.setRole(fresh.username, { role: 'curator' })).expectStatus(200);
    assert.equal((await api.setRole(fresh.username, { role: 'listener' })).expectStatus(200).json.role, 'listener');
    (await fresh.api.admin.createArtist({ name: `Demoted ${run}`, artist_type: 'group' })).expectError(
      403,
      'forbidden',
    );
  });

  testCase('I1', 'unknown role', async ({ scope, admin }) => {
    const fresh = await scope.user();
    (await (await admin()).api.admin.setRole(fresh.username, { role: 'superuser' })).expectError(422);
  });

  testCase('I2', 'own role', async ({ admin }) => {
    const me = await admin();
    (await me.api.admin.setRole(me.username, { role: 'listener' })).expectError(422, 'cannot_change_own_role');
  });

  testCase('N1', 'unknown user', async ({ admin, missing }) => {
    (await (await admin()).api.admin.setRole(missing, { role: 'curator' })).expectError(404);
  });

  testCase('E1', 'empty object', async ({ scope, admin }) => {
    const fresh = await scope.user();
    (await (await admin()).api.admin.setRole(fresh.username, {})).expectError(422, undefined, { fields: ['role'] });
  });

  testCase('F1', 'curator or listener', async ({ scope, admin, stranger }) => {
    const target = await scope.user();
    const promoted = await scope.user();
    (await (await admin()).api.admin.setRole(promoted.username, { role: 'curator' })).expectStatus(200);
    await checkEach([promoted, stranger], async (caller) =>
      (await caller.api.admin.setRole(target.username, { role: 'curator' })).expectError(403, 'forbidden'),
    );
  });

  testCase('U1', 'no token', async ({ anon, stranger }) => {
    (await anon.api.admin.setRole(stranger.username, { role: 'curator' })).expectError(401, 'unauthorized');
  });
});

endpoint('T-ADMU-02', 'PUT /admin/users/{username}/password', () => {
  testCase('H1', 'set a password: the old sessions end', async ({ scope, admin, anon, run }) => {
    const fresh = await scope.user();
    const password = `Reset-pass-${run}`;
    (await (await admin()).api.admin.setPassword(fresh.username, { password })).expectStatus(204);
    (await anon.api.auth.login({ username: fresh.username, password })).expectStatus(200);
    (await anon.api.auth.refresh({ refresh_token: fresh.refresh })).expectError(401, 'invalid_grant');
  });

  testCase('I1', 'too short', async ({ scope, admin }) => {
    const fresh = await scope.user();
    (await (await admin()).api.admin.setPassword(fresh.username, { password: 'Short-1' })).expectError(422, undefined, {
      fields: ['password'],
    });
  });

  testCase('N1', 'unknown user', async ({ admin, missing, run }) => {
    (await (await admin()).api.admin.setPassword(missing, { password: `Reset-pass-${run}` })).expectError(404);
  });

  testCase('E1', 'empty object', async ({ scope, admin }) => {
    const fresh = await scope.user();
    (await (await admin()).api.admin.setPassword(fresh.username, {})).expectError(422);
  });

  testCase('F1', 'listener', async ({ scope, stranger, run }) => {
    const fresh = await scope.user();
    (await stranger.api.admin.setPassword(fresh.username, { password: `Reset-pass-${run}` })).expectError(
      403,
      'forbidden',
    );
  });

  testCase('U1', 'no token', async ({ anon, stranger, run }) => {
    (await anon.api.admin.setPassword(stranger.username, { password: `Reset-pass-${run}` })).expectError(
      401,
      'unauthorized',
    );
  });
});
