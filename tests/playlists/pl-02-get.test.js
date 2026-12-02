// T-PL-02 GET /playlists/{id} · Auth: – / ✓ · Covers: PL-06 to PL-09, ROLE-09 to ROLE-17 · Data: fixture playlists
import assert from 'node:assert/strict';
import { MISSING_ID } from '#src/fixtures/constants.js';
import { endpoint, testCase } from '#src/runner/cases.js';

endpoint('T-PL-02', 'GET /playlists/{id}', () => {
  testCase('H1', 'public playlist, anon', async ({ anon, plPublic }) => {
    const p = (await anon.api.playlists.read(plPublic.id))
      .expectStatus(200)
      .expectEtag()
      .expectSchema('playlist-detail').json;
    assert.equal(p.visibility, 'public');
    assert.ok(!('my_access' in p), 'no my_access for anon');
    assert.ok(!('share_token' in p), 'no share_token for anon');
  });

  testCase('H2', 'the owner sees the share token', async ({ owner, plPrivate }) => {
    const p = (await owner.api.playlists.read(plPrivate.id)).expectStatus(200).expectSchema('playlist-detail').json;
    assert.equal(p.share_token, plPrivate.shareToken);
    assert.deepEqual(p.my_access, { can_view: true, can_edit: true, is_following: false });
  });

  testCase('H3', 'a viewer opens a private playlist', async ({ viewer, plShared }) => {
    const p = (await viewer.api.playlists.read(plShared.id)).expectStatus(200).json;
    assert.equal(p.my_access.can_edit, false);
    assert.ok(!('share_token' in p), 'no share_token for a viewer');
  });

  testCase('H4', 'editor', async ({ editor, plShared }) => {
    const p = (await editor.api.playlists.read(plShared.id)).expectStatus(200).json;
    assert.equal(p.my_access.can_edit, true);
    assert.ok(!('share_token' in p), 'no share_token for an editor');
  });

  testCase('H5', 'is_following', async ({ owner, plPublic }) => {
    assert.equal((await owner.api.playlists.read(plPublic.id)).expectStatus(200).json.my_access.is_following, true);
  });

  testCase('N2', 'private, anon: 404, not 403', async ({ anon, plPrivate }) => {
    (await anon.api.playlists.read(plPrivate.id)).expectError(404);
  });

  testCase('N2b', 'private, stranger', async ({ stranger, plPrivate }) => {
    (await stranger.api.playlists.read(plPrivate.id)).expectError(404);
  });

  testCase('N1', 'unknown ID', async ({ anon }) => {
    (await anon.api.playlists.read(MISSING_ID)).expectError(404, 'not_found');
  });

  testCase('I1', 'wrong type', async ({ anon }) => {
    (await anon.api.playlists.read('abc')).expectError(400, 'bad_request');
  });
});
