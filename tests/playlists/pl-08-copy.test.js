// T-PL-08 POST /playlists/{id}/copy · Auth: ✓ · Covers: PL-20, G-04 · Data: pl_public, pl_private, stranger, fresh
// Copies are deleted after each test by the scope's tracker (also a copy the API should have refused).
import assert from 'node:assert/strict';
import { MISSING_ID, PLAYLIST_LIMIT, text } from '#src/fixtures/constants.js';
import { endpoint, testCase } from '#src/runner/cases.js';

endpoint('T-PL-08', 'POST /playlists/{id}/copy', () => {
  testCase('H1', 'copy a public playlist', async ({ stranger, plPublic, catalog }) => {
    const res = (await stranger.api.playlists.copy(plPublic.id))
      .expectStatus(201)
      .expectSchema('playlist-detail')
      .expectLocation(/\/api\/v1\/playlists\/\d+$/);
    const copy = res.json;
    assert.notEqual(copy.playlist_id, plPublic.id, 'a new playlist');
    assert.equal(copy.name, plPublic.name);
    assert.equal(copy.owner.username, stranger.username);
    assert.equal(copy.visibility, 'private');
    const tracks = (await stranger.api.tracks.list(copy.playlist_id)).expectStatus(200).json.items;
    assert.deepEqual(
      tracks.map((i) => i.track.track_id),
      catalog.t123,
      'the same tracks in the same order',
    );
  });

  testCase('H2', 'copy with a new name', async ({ stranger, plPublic, run }) => {
    const copy = (await stranger.api.playlists.copy(plPublic.id, { name: `My copy ${run}` })).expectStatus(201).json;
    assert.equal(copy.name, `My copy ${run}`);
  });

  testCase('H3', 'the owner copies their own private playlist', async ({ owner, plPrivate }) => {
    (await owner.api.playlists.copy(plPrivate.id)).expectStatus(201);
  });

  testCase('N2', "someone else's private playlist", async ({ stranger, plPrivate }) => {
    (await stranger.api.playlists.copy(plPrivate.id)).expectError(404);
  });

  testCase('N1', 'unknown ID', async ({ stranger }) => {
    (await stranger.api.playlists.copy(MISSING_ID)).expectError(404, 'not_found');
  });

  testCase('I1', 'name too long', async ({ stranger, plPublic }) => {
    (await stranger.api.playlists.copy(plPublic.id, { name: text.x(121) })).expectError(422, undefined, {
      fields: ['name'],
    });
  });

  testCase('I2', 'malformed JSON', async ({ stranger, plPublic }) => {
    (await stranger.api.playlists.copy(plPublic.id, undefined, { raw: '{"name": ' })).expectError(400, 'bad_request');
  });

  testCase('L1', 'the caller already owns 20', async ({ scope, plPublic }) => {
    const fresh = await scope.userWithPlaylists(PLAYLIST_LIMIT);
    (await fresh.api.playlists.copy(plPublic.id)).expectError(422, 'playlist_limit_reached');
  });

  testCase(
    'L2',
    'source over 20 tracks',
    { skip: "Q-T-06: no public playlist over 20 tracks exists to copy, so the case can't be reached" },
    async () => {},
  );

  testCase('E1', 'empty name', async ({ stranger, plPublic }) => {
    (await stranger.api.playlists.copy(plPublic.id, { name: '' })).expectError(422, undefined, { fields: ['name'] });
  });

  testCase('U1', 'no token', async ({ anon, plPublic }) => {
    (await anon.api.playlists.copy(plPublic.id)).expectError(401, 'unauthorized');
  });
});
