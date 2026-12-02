// T-PL-04 DELETE /playlists/{id} · Auth: owner · Covers: PL-14
// Data: pl_fresh owned by owner, made public by the owner's favorite, favorited by a fresh user,
// editor as editor. The owner may have 5 favorites: tests that add one take the `owner-favorites` lock.
import assert from 'node:assert/strict';
import { assertExcludes, pluck } from '#src/assertions.js';
import { MISSING_ID, STALE_ETAG } from '#src/fixtures/constants.js';
import { endpoint, testCase } from '#src/runner/cases.js';

const OWNER_FAVORITES = 'owner-favorites';

endpoint('T-PL-04', 'DELETE /playlists/{id}', () => {
  testCase(
    'H1',
    'delete: it leaves everyone’s favorites',
    { lock: OWNER_FAVORITES },
    async ({ scope, owner, anon }) => {
      const playlist = await scope.sharedPlaylist();
      await scope.favorite(owner, playlist);
      const fresh = await scope.user();
      await scope.favorite(fresh, playlist);

      (await owner.api.playlists.remove(playlist.id)).expectStatus(204);
      (await anon.api.playlists.read(playlist.id)).expectError(404);
      assertExcludes(
        pluck((await owner.api.account.playlists({ limit: 100 })).json.items, 'playlist_id'),
        playlist,
        '/me/playlists',
      );
      assertExcludes(
        pluck((await anon.api.users.favorites(fresh.username)).json.items, 'playlist_id'),
        playlist,
        'favorites',
      );
      assert.equal((await fresh.api.account.me()).json.favorite_count, 0, "fresh's favorite_count (D-13)");
    },
  );

  testCase('H2', 'with a current If-Match', async ({ scope, owner }) => {
    const playlist = await scope.sharedPlaylist();
    (await owner.api.playlists.remove(playlist.id, { ifMatch: await playlist.etag() })).expectStatus(204);
  });

  testCase('P1', 'stale version: the playlist still exists', async ({ scope, owner }) => {
    const playlist = await scope.sharedPlaylist();
    (await owner.api.playlists.remove(playlist.id, { ifMatch: STALE_ETAG })).expectError(412, 'precondition_failed');
    (await owner.api.playlists.read(playlist.id)).expectStatus(200);
  });

  testCase('F1', "an editor can't delete", async ({ scope, editor }) => {
    const playlist = await scope.sharedPlaylist();
    (await editor.api.playlists.remove(playlist.id)).expectError(403, 'forbidden');
  });

  testCase('F1b', 'stranger, public playlist', { lock: OWNER_FAVORITES }, async ({ scope, owner, stranger }) => {
    const playlist = await scope.favorite(owner, await scope.sharedPlaylist());
    (await stranger.api.playlists.remove(playlist.id)).expectError(403, 'forbidden');
  });

  testCase('N2', 'stranger, private playlist', async ({ stranger, plPrivate }) => {
    (await stranger.api.playlists.remove(plPrivate.id)).expectError(404);
  });

  testCase('N1', 'unknown ID', async ({ owner }) => {
    (await owner.api.playlists.remove(MISSING_ID)).expectError(404, 'not_found');
  });

  testCase('I1', 'wrong type', async ({ owner }) => {
    (await owner.api.playlists.remove('abc')).expectError(400, 'bad_request');
  });

  testCase('U1', 'no token', async ({ anon, plPublic }) => {
    (await anon.api.playlists.remove(plPublic.id)).expectError(401, 'unauthorized');
  });
});
