// T-PL-05 GET /playlists/random · Auth: – / ✓ · Covers: G-06 · Data: pl_public, stranger
import assert from 'node:assert/strict';
import { assertExcludes, assertIncludes, checkEach, pluck } from '#src/assertions.js';
import { endpoint, testCase } from '#src/runner/cases.js';

endpoint('T-PL-05', 'GET /playlists/random', () => {
  testCase('H1', 'random public playlists, anon', async ({ anon }) => {
    const sample = (await anon.api.playlists.random({ limit: 5 }))
      .expectStatus(200)
      .expectSchema('playlist-sample').json;
    assert.ok(sample.items.length <= 5, 'at most 5 items');
    assert.ok(
      sample.items.every((p) => p.visibility === 'public'),
      'every item is public',
    );
    assert.ok(!('total' in sample), 'no total');
  });

  testCase('H2', "excludes the caller's own playlists and favorites", async ({ owner, plPublic }) => {
    const ids = pluck((await owner.api.playlists.random({ limit: 100 })).expectStatus(200).json.items, 'playlist_id');
    assertExcludes(ids, plPublic, 'the owner’s sample');
  });

  testCase('H3', "other users' public playlists", async ({ stranger, plPublic }) => {
    const ids = pluck(
      (await stranger.api.playlists.random({ limit: 100 })).expectStatus(200).json.items,
      'playlist_id',
    );
    assertIncludes(ids, plPublic, 'the stranger’s sample');
  });

  testCase('H4', 'exclude', async ({ stranger, plPublic }) => {
    const ids = pluck(
      (await stranger.api.playlists.random({ limit: 100, exclude: plPublic.id })).expectStatus(200).json.items,
      'playlist_id',
    );
    assertExcludes(ids, plPublic);
  });

  testCase('H5', 'default limit', async ({ anon }) => {
    assert.ok((await anon.api.playlists.random()).expectStatus(200).json.items.length <= 12, 'at most 12 items');
  });

  testCase('I1', 'limit out of range', async ({ anon }) => {
    await checkEach([0, 101], async (limit) => (await anon.api.playlists.random({ limit })).expectError(422));
  });

  testCase('I2', 'wrong type', async ({ anon }) => {
    await checkEach([{ limit: 'abc' }, { exclude: 'abc' }], async (query) =>
      (await anon.api.playlists.random(query)).expectError(400, 'bad_request'),
    );
  });

  testCase('E1', 'empty exclude (design row "E")', async ({ anon }) => {
    (await anon.api.playlists.random({ exclude: '' })).expectStatus(200);
  });
});
