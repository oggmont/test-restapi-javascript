// T-PLT-01 GET /playlists/{id}/tracks · T-PLT-02 GET /playlists/shared/{share_token}/tracks
// Auth: – / ✓ · Covers: PLT-03, PLT-04, GEN-11, PL-18 · Data: fixture playlists
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { assertTrackOrder, checkEach, pluck } from '#src/assertions.js';
import { MISSING_ID } from '#src/fixtures/constants.js';
import { endpoint, testCase } from '#src/runner/cases.js';

endpoint('T-PLT-01', 'GET /playlists/{id}/tracks', () => {
  testCase('H1', 'entries in order, anon', async ({ anon, owner, plPublic, catalog }) => {
    const page = (await anon.api.tracks.list(plPublic.id))
      .expectStatus(200)
      .expectSchema('playlist-tracks-page')
      .expectPaged().json;
    assert.equal(page.playlist_id, plPublic.id);
    assert.ok(Number.isInteger(page.version), 'version');
    assertTrackOrder(page, catalog.t123);
    for (const entry of page.items) {
      assert.ok(entry.added_at, 'added_at');
      assert.equal(entry.added_by.username, owner.username);
      for (const key of ['track_id', 'name', 'duration_ms', 'duration', 'artists', 'album']) {
        assert.ok(key in entry.track, `track.${key}`);
      }
      assert.ok(!('is_liked' in entry.track), 'no is_liked for anon');
    }
  });

  testCase('H2', 'is_liked with a token', async ({ scope, plPublic, catalog }) => {
    const fresh = await scope.user();
    (await fresh.api.library.like(catalog.t1)).expectStatus(204);
    const page = (await fresh.api.tracks.list(plPublic.id)).expectStatus(200).json;
    assert.deepEqual(pluck(page.items, 'track.is_liked'), [true, false, false]);
  });

  testCase('H3', 'paging', async ({ anon, plPublic }) => {
    const page = (await anon.api.tracks.list(plPublic.id, { limit: 2 })).expectStatus(200).expectPaged(2, 0).json;
    assert.equal(page.items.length, 2);
    assert.equal(page.total, 3);
  });

  testCase('H4', 'keyset cursor', async ({ anon, plPublic }) => {
    const page = (await anon.api.tracks.list(plPublic.id, { after_position: 1 })).expectStatus(200).json;
    assert.equal(page.items[0]?.position, 2);
  });

  testCase('H5', 'a viewer opens private entries', async ({ viewer, plShared }) => {
    (await viewer.api.tracks.list(plShared.id)).expectStatus(200);
  });

  testCase('N2', 'private, anon or stranger', async ({ anon, stranger, plPrivate }) => {
    await checkEach([anon, stranger], async (caller) => (await caller.api.tracks.list(plPrivate.id)).expectError(404));
  });

  testCase('N1', 'unknown ID', async ({ anon }) => {
    (await anon.api.tracks.list(MISSING_ID)).expectError(404, 'not_found');
  });

  testCase('I1', 'wrong type', async ({ anon, plPublic }) => {
    (await anon.api.tracks.list('abc')).expectError(400, 'bad_request');
    (await anon.api.tracks.list(plPublic.id, { after_position: 'abc' })).expectError(400, 'bad_request');
  });

  testCase('I2', 'out of range', async ({ anon, plPublic }) => {
    await checkEach([{ after_position: -1 }, { limit: 0 }], async (query) =>
      (await anon.api.tracks.list(plPublic.id, query)).expectError(422),
    );
  });

  testCase('E1', 'empty playlist', async ({ scope, owner }) => {
    const empty = await scope.playlist(owner, { tracks: [] });
    (await owner.api.tracks.list(empty.id)).expectEmptyPage();
  });
});

endpoint('T-PLT-02', 'GET /playlists/shared/{share_token}/tracks', () => {
  testCase('H1', 'entries by share link', async ({ anon, plPublic }) => {
    const shared = (await anon.api.tracks.listShared(plPublic.shareToken))
      .expectStatus(200)
      .expectSchema('playlist-tracks-page').json;
    const direct = (await anon.api.tracks.list(plPublic.id)).json;
    assert.deepEqual(shared.items, direct.items, 'the same items as T-PLT-01 H1');
  });

  testCase('N1', "a private playlist's link", async ({ anon, plPrivate }) => {
    (await anon.api.tracks.listShared(plPrivate.shareToken)).expectError(404);
  });

  testCase('N1b', 'unknown token', async ({ anon }) => {
    (await anon.api.tracks.listShared(randomUUID())).expectError(404);
  });

  testCase('I1', 'malformed token', async ({ anon }) => {
    (await anon.api.tracks.listShared('abc')).expectError(404);
  });
});
