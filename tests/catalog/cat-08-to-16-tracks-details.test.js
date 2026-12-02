// T-CAT-08 … T-CAT-16: track search, random tracks and the detail pages · Auth: – (public, read-only)
// Covers: G-05, G-12, DB-06, DB-08, CAT-09 to CAT-16
import assert from 'node:assert/strict';
import { assertDistinct, assertExcludes, assertIncludes, checkEach, pluck } from '#src/assertions.js';
import { MISSING_ID, text } from '#src/fixtures/constants.js';
import { endpoint, testCase } from '#src/runner/cases.js';

endpoint('T-CAT-08', 'GET /tracks?q=', () => {
  testCase('H1', 'search by artist name', async ({ anon }) => {
    const res = (await anon.api.catalog.searchTracks({ q: 'daft punk' }))
      .expectStatus(200)
      .expectSchema('track-search');
    const body = res.json;
    assert.equal(body.query, 'daft punk');
    assert.ok(body.total >= 1, 'total ≥ 1');
    assertIncludes(
      body.items.flatMap((i) => i.artists),
      'Daft Punk',
      'artists',
    );
  });

  testCase('H2', 'search by album title', async ({ anon, catalog }) => {
    const page = (await anon.api.catalog.searchTracks({ q: 'abbey road', limit: 100 })).expectStatus(200).json;
    assertIncludes(pluck(page.items, 'track_id'), catalog.t1);
  });

  testCase('H3', 'accent-insensitive', async ({ anon }) => {
    const page = (await anon.api.catalog.searchTracks({ q: 'jose jose' })).expectStatus(200).json;
    assertIncludes(
      page.items.flatMap((i) => i.artists),
      'José José',
      'artists',
    );
  });

  testCase('H4', 'paging', async ({ anon }) => {
    const page = (await anon.api.catalog.searchTracks({ q: 'the', limit: 2, offset: 2 }))
      .expectStatus(200)
      .expectPaged(2, 2).json;
    assert.equal(page.items.length, 2);
    assert.ok(page.total > 2, 'total > 2');
  });

  testCase('H5', 'is_liked with a token', async ({ scope, catalog }) => {
    const fresh = await scope.user();
    (await fresh.api.library.like(catalog.t1)).expectStatus(204);
    const page = (await fresh.api.catalog.searchTracks({ q: 'come together', limit: 100 })).expectStatus(200).json;
    assert.equal(page.items.find((i) => i.track_id === catalog.t1)?.is_liked, true);
  });

  testCase('H6', 'no match', async ({ anon, run }) => {
    (await anon.api.catalog.searchTracks({ q: `zzqqxx${run}` })).expectEmptyPage();
  });

  testCase('E1', 'one character', async ({ anon }) => {
    (await anon.api.catalog.searchTracks({ q: 'a' })).expectError(422, 'query_too_short');
  });

  testCase('E2', 'empty or blank', async ({ anon }) => {
    await checkEach(['', '  '], async (q) => (await anon.api.catalog.searchTracks({ q })).expectError(422));
  });

  testCase('I1', 'too long', async ({ anon }) => {
    (await anon.api.catalog.searchTracks({ q: text.x(101) })).expectError(422);
  });

  testCase('I2', 'paging out of range', async ({ anon }) => {
    (await anon.api.catalog.searchTracks({ q: 'daft', limit: 0 })).expectError(422);
  });
});

endpoint('T-CAT-09', 'GET /tracks/random', () => {
  testCase('H1', 'random tracks', async ({ anon }) => {
    const sample = (await anon.api.catalog.randomTracks()).expectStatus(200).expectSchema('track-sample').json;
    assert.equal(sample.items.length, 20);
    assertDistinct(pluck(sample.items, 'track_id'), 'track_id');
    assert.ok(!('total' in sample), 'no total');
  });

  testCase('H2', 'limit', async ({ anon }) => {
    assert.equal((await anon.api.catalog.randomTracks({ limit: 5 })).expectStatus(200).json.items.length, 5);
  });

  testCase('H3', 'exclude', async ({ anon, catalog }) => {
    const query = { limit: 50, exclude: `${catalog.t1},${catalog.t2}` };
    const ids = pluck((await anon.api.catalog.randomTracks(query)).expectStatus(200).json.items, 'track_id');
    assertExcludes(ids, catalog.t1);
    assertExcludes(ids, catalog.t2);
  });

  testCase('H4', 'is_liked with a token', async ({ stranger }) => {
    const items = (await stranger.api.catalog.randomTracks()).expectStatus(200).json.items;
    assert.ok(
      items.every((i) => typeof i.is_liked === 'boolean'),
      'is_liked on every item',
    );
  });

  testCase('I1', 'limit out of range', async ({ anon }) => {
    await checkEach([0, 101], async (limit) => (await anon.api.catalog.randomTracks({ limit })).expectError(422));
  });

  testCase('I2', 'wrong type', async ({ anon }) => {
    await checkEach([{ limit: 'abc' }, { exclude: 'abc' }], async (query) =>
      (await anon.api.catalog.randomTracks(query)).expectError(400, 'bad_request'),
    );
  });

  testCase('E1', 'empty exclude', async ({ anon }) => {
    (await anon.api.catalog.randomTracks({ exclude: '' })).expectStatus(200);
  });
});

endpoint('T-CAT-10', 'GET /tracks/{id}', () => {
  testCase('H1', 'track details', async ({ anon, catalog }) => {
    const track = (await anon.api.catalog.track(catalog.t2)).expectStatus(200).expectSchema('track-detail').json;
    assert.equal(track.name, 'Something');
    assert.equal(track.album?.title, 'Abbey Road');
    assert.match(String(track.composer), /George Harrison/);
  });

  testCase('N1', 'unknown track', async ({ anon }) => {
    (await anon.api.catalog.track(MISSING_ID)).expectError(404);
  });

  testCase('I1', 'wrong type', async ({ anon }) => {
    (await anon.api.catalog.track('abc')).expectError(400, 'bad_request');
  });
});

endpoint('T-CAT-11', 'GET /songs/{id}', () => {
  testCase('H1', 'song with credits', async ({ anon, catalog }) => {
    const song = (await anon.api.catalog.song(catalog.songId)).expectStatus(200).expectSchema('song-detail').json;
    assert.equal(song.title, 'Something');
    assert.equal(song.credits.find((c) => c.name === 'George Harrison')?.role, 'writer');
  });

  testCase('N1', 'unknown song', async ({ anon }) => {
    (await anon.api.catalog.song(MISSING_ID)).expectError(404);
  });

  testCase('I1', 'wrong type', async ({ anon }) => {
    (await anon.api.catalog.song('abc')).expectError(400, 'bad_request');
  });
});

endpoint('T-CAT-12', 'GET /songs/{id}/recordings', () => {
  testCase('H1', 'every recording', async ({ anon, catalog }) => {
    const body = (await anon.api.catalog.recordings(catalog.songId)).expectStatus(200).expectSchema('recordings').json;
    assert.ok(Array.isArray(body.song.credits), 'song with credits');
    const recording = body.items.find((i) => i.track_id === catalog.t2);
    assert.equal(recording?.album_title, 'Abbey Road');
    assert.equal(recording?.release_year, 1969);
  });

  testCase('N1', 'unknown song', async ({ anon }) => {
    (await anon.api.catalog.recordings(MISSING_ID)).expectError(404);
  });

  testCase('I1', 'wrong type', async ({ anon }) => {
    (await anon.api.catalog.recordings('abc')).expectError(400, 'bad_request');
  });
});

endpoint('T-CAT-13', 'GET /people/{id}', () => {
  testCase('H1', 'person page', async ({ anon, catalog }) => {
    const person = (await anon.api.catalog.person(catalog.personId))
      .expectStatus(200)
      .expectSchema('person-detail').json;
    assert.equal(person.name, 'George Harrison');
    assertIncludes(pluck(person.bands, 'artist.name'), 'The Beatles', 'bands');
    assertIncludes(pluck(person.credits, 'title'), 'Something', 'songwriting credits');
  });

  testCase('N1', 'unknown person', async ({ anon }) => {
    (await anon.api.catalog.person(MISSING_ID)).expectError(404);
  });

  testCase('I1', 'wrong type', async ({ anon }) => {
    (await anon.api.catalog.person('abc')).expectError(400, 'bad_request');
  });
});

endpoint('T-CAT-14', 'GET /genres', () => {
  testCase('H1', 'genre tree', async ({ anon }) => {
    const roots = (await anon.api.catalog.genres()).expectStatus(200).expectSchema('genre-tree').json;
    assertIncludes(pluck(roots, 'name'), 'Rock', 'root genres');
    const ids = [];
    const walk = (nodes) =>
      nodes.forEach((n) => {
        assert.ok('genre_id' in n && 'name' in n && Array.isArray(n.children), 'genre_id, name, children');
        ids.push(n.genre_id);
        walk(n.children);
      });
    walk(roots);
    assertDistinct(ids, 'genre_id');
  });
});

endpoint('T-CAT-15', 'GET /genres/{id}/albums', () => {
  testCase('H1', 'albums in a genre and its subgenres', async ({ anon, catalog }) => {
    const page = (await anon.api.catalog.genreAlbums(catalog.genreId, { limit: 100 }))
      .expectStatus(200)
      .expectSchema('album-page').json;
    assertIncludes(pluck(page.items, 'album_id'), catalog.albumId, 'Rock albums');
  });

  testCase('H2', 'primary genre only, a subset', async ({ anon, catalog }) => {
    const all = (await anon.api.catalog.genreAlbums(catalog.genreId)).expectStatus(200).json.total;
    const primary = (await anon.api.catalog.genreAlbums(catalog.genreId, { primary_only: true })).expectStatus(200).json
      .total;
    assert.ok(primary <= all, `primary_only total ${primary} must be ≤ ${all}`);
  });

  testCase('N1', 'unknown genre', async ({ anon }) => {
    (await anon.api.catalog.genreAlbums(MISSING_ID)).expectError(404);
  });

  testCase('I1', 'wrong type', async ({ anon, catalog }) => {
    (await anon.api.catalog.genreAlbums('abc')).expectError(400, 'bad_request');
    (await anon.api.catalog.genreAlbums(catalog.genreId, { primary_only: 'maybe' })).expectError(400, 'bad_request');
  });
});

endpoint('T-CAT-16', 'GET /labels/{slug}', () => {
  testCase('H1', 'label with its albums', async ({ anon, catalog }) => {
    const label = (await anon.api.catalog.label(catalog.labelSlug)).expectStatus(200).expectSchema('label-detail').json;
    assert.equal(label.name, 'Apple');
    assertIncludes(pluck(label.albums.items, 'title'), 'Abbey Road', "the label's albums");
  });

  testCase('N1', 'unknown label', async ({ anon, missing }) => {
    (await anon.api.catalog.label(missing)).expectError(404);
  });
});
