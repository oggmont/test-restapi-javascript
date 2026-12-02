// T-LIB-01 … T-LIB-07: liked tracks and saved albums · Auth: ✓ · Covers: LIB-01 to LIB-06, GEN-11, GEN-12
// Every library test runs as a fresh user, so the lists start empty (§9.7).
import assert from 'node:assert/strict';
import { pluck } from '#src/assertions.js';
import { MISSING_ID, text } from '#src/fixtures/constants.js';
import { endpoint, testCase } from '#src/runner/cases.js';

endpoint('T-LIB-01', 'GET /me/tracks', () => {
  testCase('H1', 'liked tracks, newest first', async ({ scope, catalog }) => {
    const fresh = await scope.user();
    (await fresh.api.library.like(catalog.t1)).expectStatus(204);
    (await fresh.api.library.like(catalog.t2)).expectStatus(204);
    const page = (await fresh.api.library.tracks())
      .expectStatus(200)
      .expectSchema('saved-track-page')
      .expectPaged().json;
    assert.deepEqual(pluck(page.items, 'track.track_id'), [catalog.t2, catalog.t1]);
    assert.ok(
      page.items.every((i) => i.saved_at),
      'saved_at',
    );
  });

  testCase('H2', 'keyset cursor', async ({ scope, catalog }) => {
    const fresh = await scope.user();
    (await fresh.api.library.like(catalog.t1)).expectStatus(204);
    (await fresh.api.library.like(catalog.t2)).expectStatus(204);
    const newest = (await fresh.api.library.tracks()).json.items[0];
    const page = (await fresh.api.library.tracks({ before: newest.saved_at, before_id: catalog.t2 })).expectStatus(
      200,
    ).json;
    assert.deepEqual(pluck(page.items, 'track.track_id'), [catalog.t1]);
  });

  testCase('I1', 'bad cursor', async ({ scope }) => {
    const fresh = await scope.user();
    (await fresh.api.library.tracks({ before: 'yesterday' })).expectError(400, 'bad_request');
  });

  testCase('I2', 'paging out of range', async ({ stranger }) => {
    (await stranger.api.library.tracks({ limit: 0 })).expectError(422, 'validation_failed');
  });

  testCase('E1', 'nothing liked', async ({ scope }) => {
    const fresh = await scope.user();
    (await fresh.api.library.tracks()).expectEmptyPage();
  });

  testCase('U1', 'no token', async ({ anon }) => {
    (await anon.api.library.tracks()).expectError(401, 'unauthorized');
  });
});

endpoint('T-LIB-02', 'PUT /me/tracks/{track_id}', () => {
  testCase('H1', 'like', async ({ scope, catalog }) => {
    const fresh = await scope.user();
    (await fresh.api.library.like(catalog.t1)).expectStatus(204);
    assert.deepEqual((await fresh.api.library.contains([catalog.t1])).json, { [catalog.t1]: true });
  });

  testCase('H2', 'idempotent', async ({ scope, catalog }) => {
    const fresh = await scope.user();
    (await fresh.api.library.like(catalog.t1)).expectStatus(204);
    (await fresh.api.library.like(catalog.t1)).expectStatus(204);
    assert.deepEqual(
      pluck((await fresh.api.library.tracks()).json.items, 'track.track_id'),
      [catalog.t1],
      'listed once',
    );
  });

  testCase('N1', 'unknown track', async ({ scope }) => {
    const fresh = await scope.user();
    (await fresh.api.library.like(MISSING_ID)).expectError(404, 'not_found');
  });

  testCase('I1', 'wrong type', async ({ stranger }) => {
    (await stranger.api.library.like('abc')).expectError(400, 'bad_request');
  });

  testCase('U1', 'no token', async ({ anon, catalog }) => {
    (await anon.api.library.like(catalog.t1)).expectError(401, 'unauthorized');
  });
});

endpoint('T-LIB-03', 'DELETE /me/tracks/{track_id}', () => {
  testCase('H1', 'unlike', async ({ scope, catalog }) => {
    const fresh = await scope.user();
    (await fresh.api.library.like(catalog.t1)).expectStatus(204);
    (await fresh.api.library.unlike(catalog.t1)).expectStatus(204);
    assert.deepEqual((await fresh.api.library.contains([catalog.t1])).json, { [catalog.t1]: false });
  });

  testCase('H2', 'idempotent', async ({ scope, catalog }) => {
    const fresh = await scope.user();
    (await fresh.api.library.unlike(catalog.t1)).expectStatus(204);
  });

  testCase('N1', 'unknown track', async ({ stranger }) => {
    (await stranger.api.library.unlike(MISSING_ID)).expectError(404, 'not_found');
  });

  testCase('I1', 'wrong type', async ({ stranger }) => {
    (await stranger.api.library.unlike('abc')).expectError(400, 'bad_request');
  });

  testCase('U1', 'no token', async ({ anon, catalog }) => {
    (await anon.api.library.unlike(catalog.t1)).expectError(401, 'unauthorized');
  });
});

endpoint('T-LIB-04', 'GET /me/tracks/contains?ids=', () => {
  testCase('H1', 'liked or not, per ID', async ({ scope, catalog }) => {
    const fresh = await scope.user();
    (await fresh.api.library.like(catalog.t1)).expectStatus(204);
    const map = (await fresh.api.library.contains(catalog.t123)).expectStatus(200).expectSchema('contains-map').json;
    assert.deepEqual(map, { [catalog.t1]: true, [catalog.t2]: false, [catalog.t3]: false });
  });

  testCase('H2', 'unknown IDs answer false', async ({ stranger }) => {
    assert.deepEqual((await stranger.api.library.contains([MISSING_ID])).expectStatus(200).json, {
      [MISSING_ID]: false,
    });
  });

  testCase('I1', 'wrong type', async ({ stranger }) => {
    (await stranger.api.library.contains('abc')).expectError(400, 'bad_request');
  });

  testCase('I2', 'not positive', async ({ stranger }) => {
    (await stranger.api.library.contains('0')).expectError(422);
  });

  testCase('I3', 'too many', async ({ stranger }) => {
    (await stranger.api.library.contains(text.ids(101))).expectError(422);
  });

  testCase('E1', 'empty or missing', async ({ stranger }) => {
    (await stranger.api.library.contains('')).expectError(422);
    (await stranger.api.library.contains(undefined)).expectError(400, 'bad_request');
  });

  testCase('U1', 'no token', async ({ anon, catalog }) => {
    (await anon.api.library.contains([catalog.t1])).expectError(401, 'unauthorized');
  });
});

endpoint('T-LIB-05', 'GET /me/albums', () => {
  testCase('H1', 'saved albums', async ({ scope, catalog }) => {
    const fresh = await scope.user();
    (await fresh.api.library.saveAlbum(catalog.albumId)).expectStatus(204);
    const page = (await fresh.api.library.albums()).expectStatus(200).expectSchema('saved-album-page').json;
    const item = page.items.find((i) => i.album.album_id === catalog.albumId);
    assert.equal(item?.album.title, 'Abbey Road');
    assert.ok(item.saved_at, 'saved_at');
  });

  testCase('I1', 'paging out of range', async ({ stranger }) => {
    (await stranger.api.library.albums({ limit: 101 })).expectError(422, 'validation_failed');
  });

  testCase('E1', 'nothing saved', async ({ scope }) => {
    const fresh = await scope.user();
    assert.deepEqual((await fresh.api.library.albums()).expectStatus(200).json.items, []);
  });

  testCase('U1', 'no token', async ({ anon }) => {
    (await anon.api.library.albums()).expectError(401, 'unauthorized');
  });
});

endpoint('T-LIB-06', 'PUT /me/albums/{album_id}', () => {
  testCase('H1', 'save an album', async ({ scope, catalog }) => {
    const fresh = await scope.user();
    (await fresh.api.library.saveAlbum(catalog.albumId)).expectStatus(204);
    assert.equal((await fresh.api.catalog.album(catalog.albumId)).json.is_saved_by_me, true);
  });

  testCase('H2', 'idempotent', async ({ scope, catalog }) => {
    const fresh = await scope.user();
    (await fresh.api.library.saveAlbum(catalog.albumId)).expectStatus(204);
    (await fresh.api.library.saveAlbum(catalog.albumId)).expectStatus(204);
  });

  testCase('N1', 'unknown album', async ({ stranger }) => {
    (await stranger.api.library.saveAlbum(MISSING_ID)).expectError(404, 'not_found');
  });

  testCase('I1', 'wrong type', async ({ stranger }) => {
    (await stranger.api.library.saveAlbum('abc')).expectError(400, 'bad_request');
  });

  testCase('U1', 'no token', async ({ anon, catalog }) => {
    (await anon.api.library.saveAlbum(catalog.albumId)).expectError(401, 'unauthorized');
  });
});

endpoint('T-LIB-07', 'DELETE /me/albums/{album_id}', () => {
  testCase('H1', 'remove a saved album', async ({ scope, catalog }) => {
    const fresh = await scope.user();
    (await fresh.api.library.saveAlbum(catalog.albumId)).expectStatus(204);
    (await fresh.api.library.removeAlbum(catalog.albumId)).expectStatus(204);
    assert.equal((await fresh.api.catalog.album(catalog.albumId)).json.is_saved_by_me, false);
  });

  testCase('H2', 'idempotent', async ({ scope, catalog }) => {
    const fresh = await scope.user();
    (await fresh.api.library.removeAlbum(catalog.albumId)).expectStatus(204);
  });

  testCase('N1', 'unknown album', async ({ stranger }) => {
    (await stranger.api.library.removeAlbum(MISSING_ID)).expectError(404, 'not_found');
  });

  testCase('I1', 'wrong type', async ({ stranger }) => {
    (await stranger.api.library.removeAlbum('abc')).expectError(400, 'bad_request');
  });

  testCase('U1', 'no token', async ({ anon, catalog }) => {
    (await anon.api.library.removeAlbum(catalog.albumId)).expectError(401, 'unauthorized');
  });
});
