// T-PL-01 POST /playlists (create) · Auth: ✓ · Covers: PL-02 to PL-05, PL-21, G-03, G-04, G-10
// Data: owner, fresh, {t1}…{t3}, {t_many}. Every playlist the API creates here, including one it
// should have refused, is deleted after the test (the scope's tracker sees the 201).
import assert from 'node:assert/strict';
import { assertTrackOrder, checkEach } from '#src/assertions.js';
import { MISSING_ID, PLAYLIST_LIMIT, text } from '#src/fixtures/constants.js';
import { endpoint, testCase } from '#src/runner/cases.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

endpoint('T-PL-01', 'POST /playlists', () => {
  testCase('H1', 'create with tracks', async ({ owner, catalog, run }) => {
    const body = { name: `Sunday ${run}`, description: 'Coffee and vinyl.', track_ids: catalog.t123 };
    const res = (await owner.api.playlists.create(body))
      .expectStatus(201)
      .expectSchema('playlist-detail')
      .expectEtag()
      .expectLocation(/\/api\/v1\/playlists\/\d+$/);
    const p = res.json;
    assert.ok(res.header('location').endsWith(`/playlists/${p.playlist_id}`), 'Location names the new playlist');
    assert.equal(p.visibility, 'private');
    assert.match(p.share_token, UUID);
    assert.equal(p.owner.username, owner.username);
    assert.equal(p.track_count, 3);
    assert.equal(p.follower_count, 0);
    assert.equal(p.is_collaborative, false);
    assertTrackOrder((await owner.api.tracks.list(p.playlist_id)).expectStatus(200).json, catalog.t123);
  });

  testCase('H2', 'name only', async ({ owner, run }) => {
    const p = (await owner.api.playlists.create({ name: `Empty ${run}` })).expectStatus(201).json;
    assert.equal(p.track_count, 0);
  });

  testCase('H3', 'empty track list is allowed', async ({ owner, run }) => {
    const p = (await owner.api.playlists.create({ name: `Empty ${run}`, track_ids: [] })).expectStatus(201).json;
    assert.equal(p.track_count, 0);
  });

  testCase('I1', "visibility can't be chosen", async ({ owner, run }) => {
    (await owner.api.playlists.create({ name: `Public ${run}`, visibility: 'public' })).expectError(
      422,
      'visibility_follows_favorites',
    );
  });

  testCase('I2', 'unknown track: nothing is created', async ({ scope, run }) => {
    const fresh = await scope.user();
    (await fresh.api.playlists.create({ name: `Bad ${run}`, track_ids: [MISSING_ID] })).expectError(
      422,
      'unknown_track',
    );
    assert.equal((await fresh.api.account.me()).json.owned_playlist_count, 0, 'owned_playlist_count unchanged');
  });

  testCase('I3', 'track ID not positive', async ({ owner, run }) => {
    await checkEach([[0], [-1]], async (track_ids) =>
      (await owner.api.playlists.create({ name: `Bad ${run}`, track_ids })).expectError(422, undefined, {
        fields: ['track_ids'],
      }),
    );
  });

  testCase('I4', 'too long or bad URL', async ({ owner, run }) => {
    await checkEach(
      [
        ['name', text.x(121)],
        ['description', text.x(2001)],
        ['cover_url', 'ftp://x'],
      ],
      async ([field, value]) =>
        (await owner.api.playlists.create({ name: `Bad ${run}`, [field]: value })).expectError(422, undefined, {
          fields: [field],
        }),
    );
  });

  testCase('I5', 'wrong type', async ({ owner, run }) => {
    (await owner.api.playlists.create({ name: `Bad ${run}`, track_ids: 'abc' })).expectError(400, 'bad_request');
  });

  testCase('I6', 'malformed JSON', async ({ owner }) => {
    (await owner.api.playlists.create(undefined, { raw: '{"name": ' })).expectError(400, 'bad_request');
  });

  testCase('L1', 'more than 20 tracks', async ({ owner, catalog, run }) => {
    (await owner.api.playlists.create({ name: `Full ${run}`, track_ids: catalog.tMany })).expectError(
      422,
      'playlist_full',
    );
  });

  testCase('L2', '21st owned playlist', async ({ scope, run }) => {
    const fresh = await scope.userWithPlaylists(PLAYLIST_LIMIT);
    (await fresh.api.playlists.create({ name: `One too many ${run}` })).expectError(422, 'playlist_limit_reached');
    assert.equal((await fresh.api.account.me()).json.owned_playlist_count, PLAYLIST_LIMIT, 'the 20 exist');
  });

  testCase('E1', 'empty object', async ({ owner }) => {
    (await owner.api.playlists.create({})).expectInvalid('name');
  });

  testCase('E2', 'blank name', async ({ owner }) => {
    await checkEach(['', '   '], async (name) =>
      (await owner.api.playlists.create({ name })).expectError(422, undefined, { fields: ['name'] }),
    );
  });

  testCase('E3', 'no body', async ({ owner }) => {
    (await owner.api.playlists.create(undefined, { noBody: true })).expectError(400, 'bad_request');
  });

  testCase('U1', 'no token', async ({ anon }) => {
    (await anon.api.playlists.create({ name: 'x' })).expectError(401, 'unauthorized');
  });
});
