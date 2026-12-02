// T-PL-03 PATCH /playlists/{id} (edit details) · Auth: owner · Covers: PL-10 to PL-12, PL-23, PL-25, G-11
// Data: pl_fresh owned by owner, editor as editor
import assert from 'node:assert/strict';
import { checkEach } from '#src/assertions.js';
import { MISSING_ID, STALE_ETAG, text } from '#src/fixtures/constants.js';
import { endpoint, testCase } from '#src/runner/cases.js';

endpoint('T-PL-03', 'PATCH /playlists/{id}', () => {
  testCase('H1', 'rename and describe', async ({ scope, owner, run }) => {
    const playlist = await scope.sharedPlaylist();
    const changes = { name: `Road Trip ${run}`, description: 'Add yours!' };
    const p = (await owner.api.playlists.update(playlist.id, changes, { ifMatch: await playlist.etag() }))
      .expectStatus(200)
      .expectSchema('playlist-detail')
      .expectEtag().json;
    assert.equal(p.name, changes.name);
    assert.equal(p.description, changes.description);
    const read = (await owner.api.playlists.read(playlist.id)).json;
    assert.equal(read.name, changes.name);
    assert.equal(read.description, changes.description);
  });

  // D-T-02: If-Match is checked on PATCH only when sent.
  testCase('H2', 'without If-Match', async ({ scope, owner, run }) => {
    const playlist = await scope.sharedPlaylist();
    (await owner.api.playlists.update(playlist.id, { name: `No tag ${run}` })).expectStatus(200);
  });

  testCase('H3', 'null clears the description', async ({ scope, owner }) => {
    const playlist = await scope.sharedPlaylist();
    (await owner.api.playlists.update(playlist.id, { description: 'temporary' })).expectStatus(200);
    assert.equal(
      (await owner.api.playlists.update(playlist.id, { description: null })).expectStatus(200).json.description,
      null,
    );
  });

  testCase('I1', "visibility can't be changed", async ({ scope, owner }) => {
    const playlist = await scope.sharedPlaylist();
    (await owner.api.playlists.update(playlist.id, { visibility: 'private' })).expectError(
      422,
      'visibility_follows_favorites',
    );
  });

  testCase('I2', 'too long, bad URL', async ({ scope, owner }) => {
    const playlist = await scope.sharedPlaylist();
    await checkEach(
      [
        ['name', text.x(121)],
        ['cover_url', 'ftp://x'],
      ],
      async ([field, value]) =>
        (await owner.api.playlists.update(playlist.id, { [field]: value })).expectError(422, undefined, {
          fields: [field],
        }),
    );
  });

  testCase('I3', 'malformed JSON', async ({ scope, owner }) => {
    const playlist = await scope.sharedPlaylist();
    (await owner.api.playlists.update(playlist.id, undefined, { raw: '{"name": ' })).expectError(400, 'bad_request');
  });

  testCase('I4', 'wrong type in path', async ({ owner }) => {
    (await owner.api.playlists.update('abc', { name: 'x' })).expectError(400, 'bad_request');
  });

  testCase('P1', 'stale version: nothing changes', async ({ scope, owner, run }) => {
    const playlist = await scope.sharedPlaylist();
    (await owner.api.playlists.update(playlist.id, { name: `Stale ${run}` }, { ifMatch: STALE_ETAG })).expectError(
      412,
      'precondition_failed',
    );
    assert.equal((await owner.api.playlists.read(playlist.id)).json.name, playlist.name, 'name unchanged');
  });

  testCase('P3', 'weak tag', async ({ scope, owner, run }) => {
    const playlist = await scope.sharedPlaylist();
    (
      await owner.api.playlists.update(playlist.id, { name: `Weak ${run}` }, { ifMatch: await playlist.weakEtag() })
    ).expectError(412);
  });

  testCase('F1', "an editor can't edit details", async ({ scope, editor, run }) => {
    const playlist = await scope.sharedPlaylist();
    (await editor.api.playlists.update(playlist.id, { name: `Editor ${run}` })).expectError(403, 'forbidden');
  });

  testCase('N2', 'stranger, private', async ({ scope, stranger, run }) => {
    const playlist = await scope.sharedPlaylist();
    (await stranger.api.playlists.update(playlist.id, { name: `Stranger ${run}` })).expectError(404);
  });

  testCase('N1', 'unknown ID', async ({ owner }) => {
    (await owner.api.playlists.update(MISSING_ID, { name: 'x' })).expectError(404, 'not_found');
  });

  testCase('E1', 'blank name', async ({ scope, owner }) => {
    const playlist = await scope.sharedPlaylist();
    (await owner.api.playlists.update(playlist.id, { name: '' })).expectError(422, undefined, { fields: ['name'] });
  });

  testCase('E2', 'no body', async ({ scope, owner }) => {
    const playlist = await scope.sharedPlaylist();
    (await owner.api.playlists.update(playlist.id, undefined, { noBody: true })).expectError(400, 'bad_request');
  });

  testCase('U1', 'no token', async ({ anon, plPublic }) => {
    (await anon.api.playlists.update(plPublic.id, { name: 'x' })).expectError(401, 'unauthorized');
  });
});
