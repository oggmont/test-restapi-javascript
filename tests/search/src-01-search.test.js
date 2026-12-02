// T-SRC-01 GET /search?q= · Auth: – · Covers: SRC-01 to SRC-05
import assert from 'node:assert/strict';
import { assertExcludes, assertIncludes, checkEach, pluck } from '#src/assertions.js';
import { text } from '#src/fixtures/constants.js';
import { endpoint, testCase } from '#src/runner/cases.js';

endpoint('T-SRC-01', 'GET /search?q=', () => {
  testCase('H1', 'search everything', async ({ anon }) => {
    const body = (await anon.api.catalog.search({ q: 'come together' }))
      .expectStatus(200)
      .expectSchema('search-results').json;
    assert.equal(body.query, 'come together');
    const named = body.items.filter((i) => i.name === 'Come Together').map((i) => i.kind);
    assertIncludes(named, 'song', 'kinds named Come Together');
    assertIncludes(named, 'track', 'kinds named Come Together');
  });

  testCase('H2', 'filter by kind', async ({ anon }) => {
    const items = (await anon.api.catalog.search({ q: 'come together', types: 'song' })).expectStatus(200).json.items;
    assert.ok(items.length > 0 && items.every((i) => i.kind === 'song'), 'every item is a song');
  });

  testCase('H3', 'accent-insensitive', async ({ anon }) => {
    const items = (await anon.api.catalog.search({ q: 'jose' })).expectStatus(200).json.items;
    assert.ok(
      items.some((i) => i.kind === 'artist' && i.name === 'José José'),
      'the artist José José',
    );
  });

  testCase('H4', 'slug on artists', async ({ anon, catalog }) => {
    const items = (await anon.api.catalog.search({ q: 'beatles', types: 'artist' })).expectStatus(200).json.items;
    assert.equal(items.find((i) => i.name === 'The Beatles')?.slug, catalog.band);
  });

  testCase('H5', 'public playlists only', async ({ anon, run, plPublic, plPrivate, plShared }) => {
    const names = pluck(
      (await anon.api.catalog.search({ q: run, types: 'playlist' })).expectStatus(200).json.items,
      'name',
    );
    assertIncludes(names, plPublic.name);
    assertExcludes(names, plPrivate.name);
    assertExcludes(names, plShared.name);
  });

  testCase('H6', 'limit', async ({ anon }) => {
    assert.ok((await anon.api.catalog.search({ q: 'the', limit: 3 })).expectStatus(200).json.items.length <= 3);
  });

  testCase('I1', 'unknown kind', async ({ anon }) => {
    (await anon.api.catalog.search({ q: 'beatles', types: 'bogus' })).expectError(422, 'invalid_type');
  });

  testCase('I2', 'too long', async ({ anon }) => {
    (await anon.api.catalog.search({ q: text.x(101) })).expectError(422);
  });

  testCase('I3', 'limit out of range', async ({ anon }) => {
    await checkEach([0, 101], async (limit) => (await anon.api.catalog.search({ q: 'the', limit })).expectError(422));
  });

  testCase('E1', 'blank', async ({ anon }) => {
    await checkEach(['', ' '], async (q) => (await anon.api.catalog.search({ q })).expectError(422));
  });

  testCase('E2', 'missing', async ({ anon }) => {
    (await anon.api.catalog.search({})).expectError(400, 'bad_request');
  });
});
