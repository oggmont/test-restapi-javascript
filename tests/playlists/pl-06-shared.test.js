// T-PL-06 GET /playlists/shared/{share_token} · Auth: – · Covers: PL-15 to PL-17
// Data: pl_public and pl_private share tokens (from the owner's create)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { endpoint, testCase } from '#src/runner/cases.js';

endpoint('T-PL-06', 'GET /playlists/shared/{share_token}', () => {
  testCase('H1', 'open by share link', async ({ anon, plPublic }) => {
    const shared = (await anon.api.playlists.shared(plPublic.shareToken))
      .expectStatus(200)
      .expectSchema('playlist-detail').json;
    const direct = (await anon.api.playlists.read(plPublic.id)).json;
    assert.ok(!('share_token' in shared), 'no share_token');
    for (const field of ['playlist_id', 'name', 'description', 'visibility', 'owner', 'track_count', 'version']) {
      assert.deepEqual(shared[field], direct[field], `${field} as in GET /playlists/{id}`);
    }
  });

  testCase('N1', "a private playlist's link is refused", async ({ anon, plPrivate }) => {
    (await anon.api.playlists.shared(plPrivate.shareToken)).expectError(404);
  });

  testCase('N1b', 'unknown token', async ({ anon }) => {
    (await anon.api.playlists.shared(randomUUID())).expectError(404, 'not_found');
  });

  testCase('I1', 'malformed token', async ({ anon }) => {
    (await anon.api.playlists.shared('abc')).expectError(404);
  });
});
