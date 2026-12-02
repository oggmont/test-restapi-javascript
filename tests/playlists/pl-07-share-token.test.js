// T-PL-07 POST /playlists/{id}/share-token (new link) · Auth: owner · Covers: PL-19
// Data: pl_fresh owned by owner, made public (the owner's favorite: `owner-favorites` lock), editor as editor
import assert from 'node:assert/strict';
import { MISSING_ID } from '#src/fixtures/constants.js';
import { endpoint, testCase } from '#src/runner/cases.js';

endpoint('T-PL-07', 'POST /playlists/{id}/share-token', () => {
  testCase('H1', 'rotate the link', { lock: 'owner-favorites' }, async ({ scope, owner, anon }) => {
    const playlist = await scope.favorite(owner, await scope.sharedPlaylist());
    (await anon.api.playlists.shared(playlist.shareToken)).expectStatus(200);
    const { share_token } = (await owner.api.playlists.newShareToken(playlist.id))
      .expectStatus(200)
      .expectSchema('share-token').json;
    assert.notEqual(share_token, playlist.shareToken, 'a new token');
    (await anon.api.playlists.shared(playlist.shareToken)).expectError(404);
    (await anon.api.playlists.shared(share_token)).expectStatus(200);
  });

  testCase('F1', "an editor can't rotate", async ({ scope, editor }) => {
    const playlist = await scope.sharedPlaylist();
    (await editor.api.playlists.newShareToken(playlist.id)).expectError(403, 'forbidden');
  });

  testCase('N2', 'stranger, private playlist', async ({ stranger, plPrivate }) => {
    (await stranger.api.playlists.newShareToken(plPrivate.id)).expectError(404);
  });

  testCase('N1', 'unknown ID', async ({ owner }) => {
    (await owner.api.playlists.newShareToken(MISSING_ID)).expectError(404, 'not_found');
  });

  testCase('I1', 'wrong type', async ({ owner }) => {
    (await owner.api.playlists.newShareToken('abc')).expectError(400, 'bad_request');
  });

  testCase('U1', 'no token', async ({ anon, plPublic }) => {
    (await anon.api.playlists.newShareToken(plPublic.id)).expectError(401, 'unauthorized');
  });
});
