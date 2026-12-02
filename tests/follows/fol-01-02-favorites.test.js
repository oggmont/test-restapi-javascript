// T-FOL-01 PUT · T-FOL-02 DELETE /me/following/playlists/{id} (favorite, unfavorite)
// Auth: ✓ · Covers: FOL-01, FOL-07, G-01, G-01b, G-10, G-11, D-12, DB-01 to DB-03
// Favorite tests run as fresh users with their own playlists, so the 5-favorite limit and
// visibility changes don't touch shared fixtures (§9.8).
import assert from 'node:assert/strict';
import { assertIncludes, checkEach, pluck } from '#src/assertions.js';
import { FAVORITE_LIMIT, MISSING_ID } from '#src/fixtures/constants.js';
import { endpoint, testCase } from '#src/runner/cases.js';

/** A fresh user with a new private playlist P. */
async function freshWithPlaylist(scope) {
  const fresh = await scope.user();
  return { fresh, p: await scope.playlist(fresh, { tracks: [] }) };
}

endpoint('T-FOL-01', 'PUT /me/following/playlists/{id}', () => {
  testCase('H1', 'favorite your own private playlist', async ({ scope, anon }) => {
    const { fresh, p } = await freshWithPlaylist(scope);
    const state = (await fresh.api.follows.favorite(p.id)).expectStatus(200).expectSchema('favorite-state').json;
    assert.deepEqual(
      { ...state, replaced: undefined },
      {
        playlist_id: p.id,
        is_favorite: true,
        visibility: 'public',
        follower_count: 1,
        my_favorite_count: 1,
        replaced: undefined,
      },
    );
    (await anon.api.playlists.read(p.id)).expectStatus(200);
  });

  testCase('H2', 'idempotent', async ({ scope }) => {
    const { fresh, p } = await freshWithPlaylist(scope);
    (await fresh.api.follows.favorite(p.id)).expectStatus(200);
    const again = (await fresh.api.follows.favorite(p.id)).expectStatus(200).json;
    assert.equal(again.follower_count, 1);
    assert.equal(again.my_favorite_count, 1);
  });

  testCase('H3', "favorite someone else's public playlist", async ({ scope, plPublic }) => {
    const fresh = await scope.user();
    assert.equal((await fresh.api.follows.favorite(plPublic.id)).expectStatus(200).json.is_favorite, true);
    (await fresh.api.follows.unfavorite(plPublic.id)).expectStatus(200);
  });

  testCase('H4', 'replace a favorite at the limit', { p3: true }, async ({ scope }) => {
    const { user, favorites, spare } = await scope.atFavoriteLimit();
    const state = (await user.api.follows.favorite(spare.id, { replaces: favorites[0].id }))
      .expectStatus(200)
      .expectSchema('favorite-state').json;
    assert.equal(state.playlist_id, spare.id);
    assert.equal(state.is_favorite, true);
    assert.deepEqual(state.replaced, { playlist_id: favorites[0].id, visibility: 'private', follower_count: 0 });
    assert.equal(state.my_favorite_count, FAVORITE_LIMIT);
  });

  testCase('L1', 'sixth favorite', async ({ scope }) => {
    const { user, spare } = await scope.atFavoriteLimit();
    (await user.api.follows.favorite(spare.id)).expectError(422, 'favorite_limit_reached');
    assert.equal((await user.api.playlists.read(spare.id)).json.visibility, 'private', 'Q stays private');
  });

  testCase('N2', "someone else's private playlist", async ({ scope, plPrivate }) => {
    const fresh = await scope.user();
    (await fresh.api.follows.favorite(plPrivate.id)).expectError(404);
  });

  testCase('N1', 'unknown playlist', async ({ stranger }) => {
    (await stranger.api.follows.favorite(MISSING_ID)).expectError(404, 'not_found');
  });

  testCase('N1b', "replaces isn't a favorite: nothing changes", async ({ scope, plPrivate }) => {
    const { fresh, p } = await freshWithPlaylist(scope);
    (await fresh.api.follows.favorite(p.id, { replaces: plPrivate.id })).expectError(404);
    assert.equal((await fresh.api.playlists.read(p.id)).json.visibility, 'private', 'P stays private');
  });

  testCase('I1', 'wrong type', async ({ scope }) => {
    const { fresh, p } = await freshWithPlaylist(scope);
    await checkEach(
      [
        ['abc', undefined],
        [p.id, { replaces: 'x' }],
      ],
      async ([id, body]) => (await fresh.api.follows.favorite(id, body)).expectError(400, 'bad_request'),
    );
  });

  testCase('I2', 'replaces not positive', async ({ scope }) => {
    const { fresh, p } = await freshWithPlaylist(scope);
    (await fresh.api.follows.favorite(p.id, { replaces: 0 })).expectError(422);
  });

  testCase('E1', 'empty object is the same as no body', async ({ scope }) => {
    const { fresh, p } = await freshWithPlaylist(scope);
    assert.equal((await fresh.api.follows.favorite(p.id, {})).expectStatus(200).json.is_favorite, true);
  });

  testCase('U1', 'no token', async ({ anon, plPublic }) => {
    (await anon.api.follows.favorite(plPublic.id)).expectError(401, 'unauthorized');
  });
});

endpoint('T-FOL-02', 'DELETE /me/following/playlists/{id}', () => {
  /** P favorited by its owner (fresh), then by fresh2. */
  async function favoritedByTwo(scope) {
    const { fresh, p } = await freshWithPlaylist(scope);
    await scope.favorite(fresh, p);
    const fresh2 = await scope.user();
    await scope.favorite(fresh2, p);
    return { fresh, fresh2, p };
  }

  testCase('H1', 'the last favorite makes it private', async ({ scope, anon }) => {
    const { fresh, p } = await freshWithPlaylist(scope);
    await scope.favorite(fresh, p);
    const state = (await fresh.api.follows.unfavorite(p.id)).expectStatus(200).expectSchema('favorite-state').json;
    assert.equal(state.is_favorite, false);
    assert.equal(state.visibility, 'private');
    assert.equal(state.follower_count, 0);
    (await anon.api.playlists.read(p.id)).expectError(404);
  });

  testCase('H2', 'it stays public while others keep it', async ({ scope, anon }) => {
    const { fresh, fresh2, p } = await favoritedByTwo(scope);
    const state = (await fresh.api.follows.unfavorite(p.id)).expectStatus(200).json;
    assert.equal(state.visibility, 'public');
    assert.equal(state.follower_count, 1);
    assertIncludes(
      pluck((await anon.api.users.favorites(fresh2.username)).json.items, 'playlist_id'),
      p,
      "fresh2's favorites",
    );
  });

  // "after H2": the test repeats H2's steps, tests never depend on each other's order.
  testCase('H3', 'the last non-owner favorite goes', async ({ scope }) => {
    const { fresh, fresh2, p } = await favoritedByTwo(scope);
    (await fresh.api.follows.unfavorite(p.id)).expectStatus(200);
    assert.equal((await fresh2.api.follows.unfavorite(p.id)).expectStatus(200).json.visibility, 'private');
    (await fresh2.api.playlists.read(p.id)).expectError(404);
  });

  testCase('H4', 'idempotent', async ({ scope }) => {
    const { fresh, p } = await freshWithPlaylist(scope);
    assert.equal((await fresh.api.follows.unfavorite(p.id)).expectStatus(200).json.is_favorite, false);
  });

  testCase('N1', 'unknown playlist (Q-T-02, closed)', async ({ stranger }) => {
    (await stranger.api.follows.unfavorite(MISSING_ID)).expectError(404);
  });

  testCase('I1', 'wrong type', async ({ stranger }) => {
    (await stranger.api.follows.unfavorite('abc')).expectError(400, 'bad_request');
  });

  testCase('U1', 'no token', async ({ anon, plPublic }) => {
    (await anon.api.follows.unfavorite(plPublic.id)).expectError(401, 'unauthorized');
  });
});
