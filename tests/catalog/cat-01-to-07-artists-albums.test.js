// T-CAT-01 … T-CAT-07: artists, members and albums · Auth: – (public, read-only)
// Covers: CAT-01 to CAT-08, CAT-17. The catalog IDs are resolved by slug at the start of the run (§4.4).
import assert from 'node:assert/strict';
import { assertIncludes, assertSorted, pluck } from '#src/assertions.js';
import { MISSING_ID } from '#src/fixtures/constants.js';
import { endpoint, testCase } from '#src/runner/cases.js';

/** Q-T-05: an unknown filter value answers 422, or 200 with no items; the test records which. */
function unknownFilter(t, res) {
  if (res.status === 200) {
    assert.deepEqual(res.json.items, [], 'a 200 must have no items');
  } else {
    res.expectError(422);
  }
  t.diagnostic(`Q-T-05 answer: ${res.status}`);
}

endpoint('T-CAT-01', 'GET /artists', () => {
  testCase('H1', 'list artists, sorted by name', async ({ anon }) => {
    const page = (await anon.api.catalog.artists({ limit: 100 }))
      .expectStatus(200)
      .expectSchema('artist-page')
      .expectPaged(100, 0).json;
    assertSorted(pluck(page.items, 'name'), { what: 'names' });
  });

  testCase('H2', 'filter by type and country', async ({ anon, catalog }) => {
    const page = (await anon.api.catalog.artists({ type: 'group', country: 'GB', limit: 100 })).expectStatus(200).json;
    assertIncludes(pluck(page.items, 'slug'), catalog.band);
    assert.ok(
      page.items.every((a) => a.artist_type === 'group' && a.country_code === 'GB'),
      'every item is a GB group',
    );
  });

  testCase('H3', 'sort by followers', async ({ anon }) => {
    const page = (await anon.api.catalog.artists({ sort: 'followers', limit: 100 })).expectStatus(200).json;
    assertSorted(pluck(page.items, 'follower_count'), { descending: true, text: false, what: 'follower_count' });
  });

  testCase('I1', 'country not two letters', async ({ anon }) => {
    (await anon.api.catalog.artists({ country: 'GBR' })).expectError(422);
  });

  testCase('I2', 'unknown sort', async ({ anon }) => {
    (await anon.api.catalog.artists({ sort: 'bogus' })).expectError(422);
  });

  testCase('I3', 'unknown type (Q-T-05, the answer is recorded)', async ({ t, anon }) => {
    unknownFilter(t, await anon.api.catalog.artists({ type: 'bogus' }));
  });

  testCase('I4', 'paging out of range', async ({ anon }) => {
    (await anon.api.catalog.artists({ limit: 101 })).expectError(422, 'validation_failed');
  });

  testCase('E1', 'empty filter', async ({ anon }) => {
    (await anon.api.catalog.artists({ country: '' })).expectError(422);
  });
});

endpoint('T-CAT-02', 'GET /artists/{slug}', () => {
  testCase('H1', 'artist page', async ({ anon, catalog }) => {
    const a = (await anon.api.catalog.artist(catalog.band)).expectStatus(200).expectSchema('artist-detail').json;
    assert.equal(a.name, 'The Beatles');
    assert.equal(a.artist_type, 'group');
    assert.equal(a.country_code, 'GB');
    assert.equal(a.formed_year, 1960);
    assert.equal(a.disbanded_year, 1970);
    for (const field of ['album_count', 'track_count', 'follower_count']) assert.ok(Number.isInteger(a[field]), field);
    assert.ok(!('is_followed_by_me' in a), 'no is_followed_by_me for anon');
  });

  testCase('H2', 'with a token', async ({ scope, catalog }) => {
    const fresh = await scope.user();
    assert.equal((await fresh.api.catalog.artist(catalog.band)).expectStatus(200).json.is_followed_by_me, false);
  });

  testCase('N1', 'unknown slug', async ({ anon, missing }) => {
    (await anon.api.catalog.artist(missing)).expectError(404, 'not_found');
  });
});

endpoint('T-CAT-03', 'GET /artists/{slug}/albums', () => {
  testCase('H1', 'discography, by release date', async ({ anon, catalog }) => {
    const page = (await anon.api.catalog.artistAlbums(catalog.band, { limit: 100 }))
      .expectStatus(200)
      .expectSchema('artist-album-page').json;
    assert.equal(page.items.find((a) => a.slug === catalog.albumSlug)?.role, 'main', 'Abbey Road, role main');
    assertSorted(pluck(page.items, 'release_date'), { text: false, what: 'release_date' });
  });

  testCase('H2', 'filter by type', async ({ anon, catalog }) => {
    const page = (await anon.api.catalog.artistAlbums(catalog.band, { type: 'studio', limit: 100 })).expectStatus(
      200,
    ).json;
    assert.ok(page.items.length > 0 && page.items.every((a) => a.album_type === 'studio'), 'every item is studio');
  });

  testCase('N1', 'unknown artist', async ({ anon, missing }) => {
    (await anon.api.catalog.artistAlbums(missing)).expectError(404, 'not_found');
  });

  testCase('I1', 'unknown type (Q-T-05, the answer is recorded)', async ({ t, anon, catalog }) => {
    unknownFilter(t, await anon.api.catalog.artistAlbums(catalog.band, { type: 'bogus' }));
  });
});

endpoint('T-CAT-04', 'GET /artists/{slug}/members', () => {
  testCase('H1', 'band line-up, one row per stint', async ({ anon, catalog }) => {
    const list = (await anon.api.catalog.members(catalog.band2)).expectStatus(200).expectSchema('member-list').json;
    const wright = list.items
      .filter((m) => m.name === 'Richard Wright')
      .map((m) => [m.joined_year, m.left_year])
      .sort();
    assert.deepEqual(wright, [
      [1965, 1979],
      [1987, 2008],
    ]);
  });

  testCase('H2', 'solo artist', async ({ anon, catalog }) => {
    const list = (await anon.api.catalog.members(catalog.solo)).expectStatus(200).json;
    assert.deepEqual(pluck(list.items, 'name'), ['José José']);
  });

  testCase('N1', 'unknown artist', async ({ anon, missing }) => {
    (await anon.api.catalog.members(missing)).expectError(404, 'not_found');
  });
});

/** The facts of T-CAT-05 H1, shared by T-CAT-06 H1. */
function assertAbbeyRoad(album, catalog) {
  assert.equal(album.album_id, catalog.albumId);
  assert.equal(album.title, 'Abbey Road');
  assert.equal(album.release_date, '1969-09-26');
  assert.equal(album.album_type, 'studio');
  assert.equal(album.label?.name, 'Apple');
  assert.equal(album.artist?.slug, catalog.band);
  assert.ok(Array.isArray(album.artists) && album.artists.length > 0, 'artists');
  assert.ok(Array.isArray(album.genres) && album.genres.length > 0, 'genres');
  assert.ok(Number.isInteger(album.track_count), 'track_count');
}

endpoint('T-CAT-05', 'GET /artists/{slug}/albums/{album_slug}', () => {
  testCase('H1', 'album by URL', async ({ anon, catalog }) => {
    const album = (await anon.api.catalog.artistAlbum(catalog.band, catalog.albumSlug))
      .expectStatus(200)
      .expectSchema('album-detail').json;
    assertAbbeyRoad(album, catalog);
  });

  testCase('N1', 'unknown album slug', async ({ anon, catalog, missing }) => {
    (await anon.api.catalog.artistAlbum(catalog.band, missing)).expectError(404);
  });

  testCase('N1b', 'album of another artist', async ({ anon, catalog }) => {
    (await anon.api.catalog.artistAlbum(catalog.band2, catalog.albumSlug)).expectError(404);
  });

  testCase('N1c', 'unknown artist', async ({ anon, catalog, missing }) => {
    (await anon.api.catalog.artistAlbum(missing, catalog.albumSlug)).expectError(404);
  });
});

endpoint('T-CAT-06', 'GET /albums/{id}', () => {
  testCase('H1', 'album by ID', async ({ anon, catalog }) => {
    const album = (await anon.api.catalog.album(catalog.albumId)).expectStatus(200).expectSchema('album-detail').json;
    assertAbbeyRoad(album, catalog);
    assert.ok(!('is_saved_by_me' in album), 'no is_saved_by_me for anon');
  });

  testCase('H2', 'with a token, after saving it', async ({ scope, catalog }) => {
    const fresh = await scope.user();
    (await fresh.api.library.saveAlbum(catalog.albumId)).expectStatus(204);
    assert.equal((await fresh.api.catalog.album(catalog.albumId)).json.is_saved_by_me, true);
  });

  testCase('N1', 'unknown ID', async ({ anon }) => {
    (await anon.api.catalog.album(MISSING_ID)).expectError(404, 'not_found');
  });

  testCase('I1', 'wrong type', async ({ anon }) => {
    (await anon.api.catalog.album('abc')).expectError(400, 'bad_request');
  });
});

endpoint('T-CAT-07', 'GET /albums/{id}/tracks', () => {
  testCase('H1', 'track listing, by disc and track number', async ({ anon, catalog }) => {
    const { track_count } = (await anon.api.catalog.album(catalog.albumId)).json;
    const list = (await anon.api.catalog.albumTracks(catalog.albumId))
      .expectStatus(200)
      .expectSchema('album-track-list').json;
    const keys = list.items.map((i) => i.disc_number * 1000 + i.track_number);
    assertSorted(keys, { text: false, what: 'disc_number, track_number' });
    assert.equal(list.items[0]?.name, 'Come Together');
    assert.equal(list.total, track_count, "total equals the album's track_count");
  });

  testCase('N1', 'unknown album', async ({ anon }) => {
    (await anon.api.catalog.albumTracks(MISSING_ID)).expectError(404);
  });

  testCase('I1', 'wrong type', async ({ anon }) => {
    (await anon.api.catalog.albumTracks('abc')).expectError(400, 'bad_request');
  });
});
