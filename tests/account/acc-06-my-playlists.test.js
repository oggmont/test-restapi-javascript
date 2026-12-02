// T-ACC-06 GET /me/playlists · Auth: ✓ · Covers: ACC-18, G-07 to G-09 · Data: owner, editor, the fixture playlists, fresh
import assert from 'node:assert/strict';
import { assertExcludes, assertIncludes, checkEach, pluck } from '#src/assertions.js';
import { endpoint, testCase } from '#src/runner/cases.js';

const byId = (page, id) => page.items.find((p) => p.playlist_id === Number(id));

endpoint('T-ACC-06', 'GET /me/playlists', () => {
  testCase('H1', 'owned and shared playlists', async ({ owner, plPrivate, plPublic, plShared }) => {
    const page = (await owner.api.account.playlists({ limit: 100 }))
      .expectStatus(200)
      .expectSchema('my-playlist-page')
      .expectPaged(100, 0).json;
    for (const [playlist, visibility] of [
      [plPrivate, 'private'],
      [plPublic, 'public'],
      [plShared, 'private'],
    ]) {
      const item = byId(page, playlist);
      assert.ok(item, `${playlist.name} must be listed`);
      assert.equal(item.my_role, 'owner');
      assert.equal(item.visibility, visibility);
      assert.equal(item.track_count, 3);
      assert.ok(Number.isInteger(item.version), 'version');
    }
  });

  testCase('H2', 'a collaborator sees the shared one', async ({ editor, plShared }) => {
    const page = (await editor.api.account.playlists({ limit: 100 })).expectStatus(200).json;
    assert.equal(byId(page, plShared)?.my_role, 'editor');
  });

  // The fixture editor owns nothing, so it first gets a playlist of its own: the filter has work to do.
  testCase('H3', 'filter by role', async ({ scope, editor, plShared }) => {
    const own = await scope.playlist(editor, { tracks: [] });
    const page = (await editor.api.account.playlists({ role: 'owner', limit: 100 })).expectStatus(200).json;
    const ids = pluck(page.items, 'playlist_id');
    assertExcludes(ids, plShared, 'role=owner');
    assertIncludes(ids, own, 'role=owner');
    assert.ok(
      page.items.every((p) => p.my_role === 'owner'),
      'every item has my_role owner',
    );
  });

  testCase('H4', 'sort by name, accent- and case-insensitive', async ({ scope }) => {
    const fresh = await scope.user();
    for (const name of ['Ébano', 'alpha', 'Beta']) await scope.playlist(fresh, { tracks: [], name });
    const page = (await fresh.api.account.playlists({ sort: 'name' })).expectStatus(200).json;
    assert.deepEqual(pluck(page.items, 'name'), ['alpha', 'Beta', 'Ébano']);
  });

  testCase('H5', 'sort by last added', async ({ scope, catalog, run }) => {
    const fresh = await scope.user();
    const older = await scope.playlist(fresh, { tracks: [], name: `Older ${run}` });
    const newer = await scope.playlist(fresh, { tracks: [], name: `Newer ${run}` });
    (await fresh.api.tracks.add(older.id, { track_ids: [catalog.t1] }, { ifMatch: await older.etag() })).expectStatus(
      201,
    );
    const page = (await fresh.api.account.playlists({ sort: 'last_added' })).expectStatus(200).json;
    assert.deepEqual(pluck(page.items, 'playlist_id'), [older.id, newer.id]);
    assert.ok(page.items[0].last_added_at, 'the older playlist has last_added_at');
    assert.equal(page.items[1].last_added_at, null, 'the newer playlist has none');
  });

  testCase('H6', 'contains a track', async ({ scope, owner, catalog, plPrivate, plPublic, plShared }) => {
    const empty = await scope.playlist(owner, { tracks: [] });
    const page = (await owner.api.account.playlists({ contains_track: catalog.t1, limit: 100 })).expectStatus(200).json;
    for (const playlist of [plPrivate, plPublic, plShared]) {
      assert.equal(byId(page, playlist)?.contains_track, true, `${playlist.name} contains {t1}`);
    }
    assert.equal(byId(page, empty)?.contains_track, false, 'the empty playlist does not');
  });

  testCase('H7', 'is_favorite', async ({ owner, plPrivate, plPublic }) => {
    const page = (await owner.api.account.playlists({ limit: 100 })).expectStatus(200).json;
    assert.equal(byId(page, plPublic)?.is_favorite, true);
    assert.equal(byId(page, plPrivate)?.is_favorite, false);
  });

  testCase('I1', 'unknown role', async ({ owner }) => {
    (await owner.api.account.playlists({ role: 'admin' })).expectError(422, 'invalid_role');
  });

  testCase('I2', 'unknown sort', async ({ owner }) => {
    (await owner.api.account.playlists({ sort: 'random' })).expectError(422, 'invalid_sort');
  });

  testCase('I3', 'wrong type', async ({ owner }) => {
    (await owner.api.account.playlists({ contains_track: 'abc' })).expectError(400, 'bad_request');
  });

  testCase('I4', 'not positive', async ({ owner }) => {
    (await owner.api.account.playlists({ contains_track: 0 })).expectStatus(422);
  });

  testCase('I5', 'paging out of range', async ({ owner }) => {
    await checkEach([{ limit: 0 }, { limit: 101 }, { offset: -1 }], async (query) =>
      (await owner.api.account.playlists(query)).expectError(422, 'validation_failed'),
    );
  });

  testCase('E1', 'no playlists', async ({ scope }) => {
    const fresh = await scope.user();
    (await fresh.api.account.playlists()).expectEmptyPage();
  });

  testCase('U1', 'no token', async ({ anon }) => {
    (await anon.api.account.playlists()).expectError(401, 'unauthorized');
  });
});
