// T-FOL-03 … T-FOL-09: following artists and users, the lists of follows, a playlist's followers
// Auth: ✓ (T-FOL-09: – / ✓) · Covers: FOL-02 to FOL-09, G-02
// Tests that follow artists take the `artists` lock, tests that follow the owner the
// `owner-followers` lock: the serial cases compare those counters before and after.
import assert from 'node:assert/strict';
import { assertIncludes, checkEach, pluck } from '#src/assertions.js';
import { MISSING_ID } from '#src/fixtures/constants.js';
import { endpoint, testCase } from '#src/runner/cases.js';

const ARTISTS = { lock: 'artists' };
const OWNER_FOLLOWERS = { lock: 'owner-followers' };

endpoint('T-FOL-03', 'PUT /me/following/artists/{slug}', () => {
  testCase('H1', 'follow an artist', ARTISTS, async ({ scope, catalog }) => {
    const fresh = await scope.user();
    (await fresh.api.follows.followArtist(catalog.band2)).expectStatus(204);
    assert.equal((await fresh.api.catalog.artist(catalog.band2)).json.is_followed_by_me, true);
  });

  testCase(
    'H2',
    'the counter goes up once',
    { ...ARTISTS, serial: true, p3: true },
    async ({ scope, anon, catalog }) => {
      const fresh = await scope.user();
      const before = (await anon.api.catalog.artist(catalog.band2)).json.follower_count;
      (await fresh.api.follows.followArtist(catalog.band2)).expectStatus(204);
      (await fresh.api.follows.followArtist(catalog.band2)).expectStatus(204);
      assert.equal((await anon.api.catalog.artist(catalog.band2)).json.follower_count, before + 1);
    },
  );

  testCase('H3', 'idempotent', ARTISTS, async ({ scope, catalog }) => {
    const fresh = await scope.user();
    (await fresh.api.follows.followArtist(catalog.band2)).expectStatus(204);
    (await fresh.api.follows.followArtist(catalog.band2)).expectStatus(204);
  });

  testCase('N1', 'unknown artist', async ({ stranger, missing }) => {
    (await stranger.api.follows.followArtist(missing)).expectError(404, 'not_found');
  });

  testCase('U1', 'no token', async ({ anon, catalog }) => {
    (await anon.api.follows.followArtist(catalog.band2)).expectError(401, 'unauthorized');
  });
});

endpoint('T-FOL-04', 'DELETE /me/following/artists/{slug}', () => {
  testCase('H1', 'unfollow', ARTISTS, async ({ scope, catalog }) => {
    const fresh = await scope.user();
    (await fresh.api.follows.followArtist(catalog.band2)).expectStatus(204);
    (await fresh.api.follows.unfollowArtist(catalog.band2)).expectStatus(204);
    assert.equal((await fresh.api.catalog.artist(catalog.band2)).json.is_followed_by_me, false);
  });

  testCase('H2', 'idempotent', async ({ scope, catalog }) => {
    const fresh = await scope.user();
    (await fresh.api.follows.unfollowArtist(catalog.band2)).expectStatus(204);
  });

  testCase('N1', 'unknown artist', async ({ stranger, missing }) => {
    (await stranger.api.follows.unfollowArtist(missing)).expectError(404, 'not_found');
  });

  testCase('U1', 'no token', async ({ anon, catalog }) => {
    (await anon.api.follows.unfollowArtist(catalog.band2)).expectError(401, 'unauthorized');
  });
});

endpoint('T-FOL-05', 'PUT /me/following/users/{username}', () => {
  testCase('H1', 'follow a user', OWNER_FOLLOWERS, async ({ scope, anon, owner }) => {
    const fresh = await scope.user();
    (await fresh.api.follows.followUser(owner.username)).expectStatus(204);
    const followers = (await anon.api.users.followers(owner.username, { limit: 100 })).json.items;
    assertIncludes(pluck(followers, 'username'), fresh.username, "the owner's followers");
    assert.equal((await anon.api.users.profile(fresh.username)).json.following_count, 1);
  });

  testCase('H2', 'idempotent', OWNER_FOLLOWERS, async ({ scope, anon, owner }) => {
    const fresh = await scope.user();
    (await fresh.api.follows.followUser(owner.username)).expectStatus(204);
    (await fresh.api.follows.followUser(owner.username)).expectStatus(204);
    assert.equal((await anon.api.users.profile(fresh.username)).json.following_count, 1);
  });

  testCase('I1', 'follow yourself', async ({ scope }) => {
    const fresh = await scope.user();
    (await fresh.api.follows.followUser(fresh.username)).expectError(422, 'cannot_follow_self');
  });

  testCase('N1', 'unknown user', async ({ stranger, missing }) => {
    (await stranger.api.follows.followUser(missing)).expectError(404, 'not_found');
  });

  testCase('U1', 'no token', async ({ anon, owner }) => {
    (await anon.api.follows.followUser(owner.username)).expectError(401, 'unauthorized');
  });
});

endpoint('T-FOL-06', 'DELETE /me/following/users/{username}', () => {
  testCase('H1', 'unfollow', OWNER_FOLLOWERS, async ({ scope, anon, owner }) => {
    const fresh = await scope.user();
    (await fresh.api.follows.followUser(owner.username)).expectStatus(204);
    (await fresh.api.follows.unfollowUser(owner.username)).expectStatus(204);
    assert.equal((await anon.api.users.profile(fresh.username)).json.following_count, 0);
  });

  testCase('H2', 'idempotent', async ({ scope, owner }) => {
    const fresh = await scope.user();
    (await fresh.api.follows.unfollowUser(owner.username)).expectStatus(204);
  });

  testCase('N1', 'unknown user', async ({ stranger, missing }) => {
    (await stranger.api.follows.unfollowUser(missing)).expectError(404, 'not_found');
  });

  testCase('U1', 'no token', async ({ anon, owner }) => {
    (await anon.api.follows.unfollowUser(owner.username)).expectError(401, 'unauthorized');
  });
});

endpoint('T-FOL-07', 'GET /me/following/artists', () => {
  testCase('H1', 'followed artists', ARTISTS, async ({ scope, catalog }) => {
    const fresh = await scope.user();
    (await fresh.api.follows.followArtist(catalog.band)).expectStatus(204);
    (await fresh.api.follows.followArtist(catalog.band2)).expectStatus(204);
    const page = (await fresh.api.follows.artists()).expectStatus(200).expectSchema('followed-artist-page').json;
    assert.deepEqual(new Set(pluck(page.items, 'artist.slug')), new Set([catalog.band, catalog.band2]));
  });

  testCase('I1', 'paging out of range', async ({ stranger }) => {
    (await stranger.api.follows.artists({ limit: 0 })).expectError(422, 'validation_failed');
  });

  testCase('E1', 'none', async ({ scope }) => {
    const fresh = await scope.user();
    (await fresh.api.follows.artists()).expectEmptyPage();
  });

  testCase('U1', 'no token', async ({ anon }) => {
    (await anon.api.follows.artists()).expectError(401, 'unauthorized');
  });
});

endpoint('T-FOL-08', 'GET /me/following/playlists', () => {
  testCase('H1', 'favorites, oldest first by default', { knownIssue: 'F-08' }, async ({ scope }) => {
    const { user } = await scope.favoritedInOrder('c', 'A', 'b');
    const page = (await user.api.follows.playlists()).expectStatus(200).expectSchema('followed-playlist-page').json;
    assert.ok(page.items.length <= 5, 'at most 5 items');
    assert.deepEqual(pluck(page.items, 'playlist.name'), ['c', 'A', 'b']);
  });

  testCase('H2', 'sort by name', async ({ scope }) => {
    const { user } = await scope.favoritedInOrder('c', 'A', 'b');
    const page = (await user.api.follows.playlists({ sort: 'name' })).expectStatus(200).json;
    assert.deepEqual(pluck(page.items, 'playlist.name'), ['A', 'b', 'c']);
  });

  testCase('I1', 'unknown sort', async ({ stranger }) => {
    (await stranger.api.follows.playlists({ sort: 'bogus' })).expectError(422, 'invalid_sort');
  });

  testCase('E1', 'no favorites', async ({ scope }) => {
    const fresh = await scope.user();
    assert.deepEqual((await fresh.api.follows.playlists()).expectStatus(200).json.items, []);
  });

  testCase('U1', 'no token', async ({ anon }) => {
    (await anon.api.follows.playlists()).expectError(401, 'unauthorized');
  });
});

endpoint('T-FOL-09', 'GET /playlists/{id}/followers', () => {
  testCase('H1', 'followers of a public playlist', async ({ anon, owner, plPublic }) => {
    const page = (await anon.api.playlists.followers(plPublic.id))
      .expectStatus(200)
      .expectSchema('user-card-page').json;
    assertIncludes(pluck(page.items, 'username'), owner.username);
  });

  testCase('N2', 'private playlist', async ({ anon, stranger, plPrivate }) => {
    await checkEach([anon, stranger], async (caller) =>
      (await caller.api.playlists.followers(plPrivate.id)).expectError(404),
    );
  });

  testCase('N1', 'unknown playlist', async ({ anon }) => {
    (await anon.api.playlists.followers(MISSING_ID)).expectError(404);
  });

  testCase('I1', 'wrong type', async ({ anon }) => {
    (await anon.api.playlists.followers('abc')).expectError(400, 'bad_request');
  });

  testCase('I2', 'paging out of range', async ({ anon, plPublic }) => {
    (await anon.api.playlists.followers(plPublic.id, { limit: 101 })).expectError(422, 'validation_failed');
  });

  testCase('E1', 'no followers', async ({ owner, plPrivate }) => {
    (await owner.api.playlists.followers(plPrivate.id)).expectEmptyPage();
  });
});
