// T-ACC-02 GET /me · Auth: ✓ · Covers: ACC-09, ROLE-08, G-04 · Data: owner, fresh
import assert from 'node:assert/strict';
import { endpoint, testCase } from '#src/runner/cases.js';

endpoint('T-ACC-02', 'GET /me', () => {
  testCase('H1', 'own profile', async ({ owner }) => {
    const me = (await owner.api.account.me()).expectStatus(200).expectSchema('my-profile').json;
    assert.equal(me.username, owner.username);
    assert.equal(me.email, owner.email);
    assert.ok(Number.isInteger(me.owned_playlist_count), 'owned_playlist_count');
    assert.ok(Number.isInteger(me.favorite_count), 'favorite_count');
    assert.equal(me.role, 'listener');
  });

  testCase('H2', 'counts of a new user', async ({ scope }) => {
    const fresh = await scope.user();
    const me = (await fresh.api.account.me()).expectStatus(200).json;
    assert.equal(me.owned_playlist_count, 0);
    assert.equal(me.favorite_count, 0);
  });

  testCase('H3', 'counts follow changes', { p3: true }, async ({ scope }) => {
    const fresh = await scope.user();
    const first = await scope.playlist(fresh, { tracks: [] });
    await scope.playlist(fresh, { tracks: [] });
    await scope.favorite(fresh, first);
    const me = (await fresh.api.account.me()).expectStatus(200).json;
    assert.equal(me.owned_playlist_count, 2);
    assert.equal(me.favorite_count, 1);
  });

  testCase('U1', 'no token', async ({ anon }) => {
    (await anon.api.account.me()).expectError(401, 'unauthorized').expectHeaderContains('www-authenticate', 'Bearer');
  });

  testCase('U4', 'deleted account', async ({ scope }) => {
    const fresh = await scope.user();
    const token = fresh.token;
    (await fresh.api.account.deleteMe()).expectStatus(204);
    (await fresh.api.account.me({ token })).expectStatus(401);
  });
});
