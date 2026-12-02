// T-ACC-04 DELETE /me · Auth: ✓ · Covers: ACC-15 to ACC-17, AUTH-13
// Data: fresh with a playlist, a liked track and a follow of owner. Tests that follow the owner take
// the `owner-followers` lock, so H2 can compare the owner's follower_count before and after.
import assert from 'node:assert/strict';
import { endpoint, testCase } from '#src/runner/cases.js';

const OWNER_FOLLOWERS = 'owner-followers';

/** A fresh user with a playlist, a liked track and a follow of the owner. */
async function freshWithData({ scope, owner, catalog }) {
  const fresh = await scope.user();
  const playlist = await scope.playlist(fresh);
  (await fresh.api.library.like(catalog.t1)).expectStatus(204);
  (await fresh.api.follows.followUser(owner.username)).expectStatus(204);
  return { fresh, playlist };
}

endpoint('T-ACC-04', 'DELETE /me', () => {
  testCase('H1', 'delete the account', { lock: OWNER_FOLLOWERS }, async (ctx) => {
    const { anon } = ctx;
    const { fresh, playlist } = await freshWithData(ctx);
    const { token, refresh, username, password } = fresh;
    (await fresh.api.account.deleteMe()).expectStatus(204);
    (await anon.api.users.profile(username)).expectError(404, 'not_found');
    (await anon.api.account.me({ token })).expectStatus(401);
    (await anon.api.auth.refresh({ refresh_token: refresh })).expectError(401, 'invalid_grant');
    (await anon.api.auth.login({ username, password })).expectError(401, 'invalid_credentials');
    (await anon.api.playlists.read(playlist.id)).expectStatus(404);
  });

  testCase('H2', 'follower counts are corrected', { serial: true, lock: OWNER_FOLLOWERS }, async (ctx) => {
    const { anon, owner } = ctx;
    const { fresh } = await freshWithData(ctx);
    const before = (await anon.api.users.profile(owner.username)).expectStatus(200).json.follower_count;
    (await fresh.api.account.deleteMe()).expectStatus(204);
    const after = (await anon.api.users.profile(owner.username)).expectStatus(200).json.follower_count;
    assert.equal(after, before - 1, "the owner's follower_count must drop by one");
  });

  testCase('H3', "entries added to someone else's playlist stay", { p3: true }, async ({ scope, owner, catalog }) => {
    const playlist = await scope.playlist(owner);
    const fresh = await scope.user();
    (await owner.api.collaborators.set(playlist.id, fresh.username, { role: 'editor' })).expectStatus(201);
    const etag = await playlist.etag();
    (await fresh.api.tracks.add(playlist.id, { track_ids: [catalog.t4] }, { ifMatch: etag })).expectStatus(201);
    (await fresh.api.account.deleteMe()).expectStatus(204);
    const items = (await owner.api.tracks.list(playlist.id)).expectStatus(200).json.items;
    const entry = items.find((i) => i.track.track_id === catalog.t4);
    assert.ok(entry, 'the entry stays (ACC-16)');
    assert.equal(entry.added_by, null, 'added_by becomes null');
  });

  testCase('U1', 'no token', async ({ anon }) => {
    (await anon.api.account.deleteMe()).expectError(401, 'unauthorized');
  });
});
