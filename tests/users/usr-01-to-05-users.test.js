// T-USR-01 … T-USR-05: public profiles and their lists · Auth: – · Covers: USR-01 to USR-05, G-02
// Data: owner (favorites pl_public; followed by editor, then stranger), viewer (follows nobody), fresh
import assert from 'node:assert/strict';
import { assertExcludes, assertIncludes, pluck } from '#src/assertions.js';
import { endpoint, testCase } from '#src/runner/cases.js';

endpoint('T-USR-01', 'GET /users/{username}', () => {
  testCase('H1', 'public profile', async ({ anon, owner }) => {
    const profile = (await anon.api.users.profile(owner.username))
      .expectStatus(200)
      .expectSchema('user-profile')
      .expectThat(
        'no email, no is_followed_by_me for anon',
        (u) => !('email' in u) && !('is_followed_by_me' in u),
      ).json;
    assert.equal(profile.username, owner.username);
    for (const field of [
      'user_id',
      'display_name',
      'bio',
      'country_code',
      'avatar_url',
      'is_verified',
      'follower_count',
      'following_count',
    ]) {
      assert.ok(field in profile, `${field} present`);
    }
  });

  testCase('H2', 'is_followed_by_me with a token', async ({ owner, stranger, viewer }) => {
    assert.equal((await stranger.api.users.profile(owner.username)).expectStatus(200).json.is_followed_by_me, true);
    assert.equal((await viewer.api.users.profile(owner.username)).expectStatus(200).json.is_followed_by_me, false);
  });

  testCase('N1', 'unknown user', async ({ anon, missing }) => {
    (await anon.api.users.profile(missing)).expectError(404, 'not_found');
  });

  testCase('I1', "username that can't exist", async ({ anon }) => {
    (await anon.api.users.profile('BAD NAME')).expectError(404, 'not_found');
  });
});

endpoint('T-USR-02', 'GET /users/{username}/playlists', () => {
  testCase('H1', 'public playlists only', async ({ anon, owner, plPrivate, plPublic, plShared }) => {
    const page = (await anon.api.users.playlists(owner.username, { limit: 100 }))
      .expectStatus(200)
      .expectSchema('playlist-summary-page')
      .expectPaged(100, 0).json;
    const ids = pluck(page.items, 'playlist_id');
    assertIncludes(ids, plPublic);
    assertExcludes(ids, plPrivate);
    assertExcludes(ids, plShared);
    assert.ok(
      page.items.every((p) => p.visibility === 'public'),
      'every item is public',
    );
  });

  testCase('H2', 'even for the owner', async ({ owner, plPrivate, plPublic, plShared }) => {
    const ids = pluck(
      (await owner.api.users.playlists(owner.username, { limit: 100 })).expectStatus(200).json.items,
      'playlist_id',
    );
    assertIncludes(ids, plPublic);
    assertExcludes(ids, plPrivate);
    assertExcludes(ids, plShared);
  });

  testCase('N1', 'unknown user', async ({ anon, missing }) => {
    (await anon.api.users.playlists(missing)).expectError(404, 'not_found');
  });

  testCase('I1', 'paging out of range', async ({ anon, owner }) => {
    (await anon.api.users.playlists(owner.username, { limit: 0 })).expectError(422, 'validation_failed');
  });

  testCase('E1', 'no public playlists', async ({ scope, anon }) => {
    const fresh = await scope.user();
    (await anon.api.users.playlists(fresh.username)).expectEmptyPage();
  });
});

endpoint('T-USR-03', 'GET /users/{username}/favorites', () => {
  testCase('H1', "a user's favorites", async ({ anon, owner, plPublic }) => {
    const list = (await anon.api.users.favorites(owner.username)).expectStatus(200).expectSchema('favorite-list').json;
    const item = list.items.find((p) => p.playlist_id === plPublic.id);
    assert.ok(item, 'pl_public is listed');
    assert.equal(item.owner.username, owner.username);
    assert.equal(item.visibility, 'public');
    assert.ok(item.favorited_at, 'favorited_at');
    assert.ok(list.items.length <= 5, 'at most 5 items');
    assert.ok(!('limit' in list), 'not paged: no limit');
  });

  testCase('H2', 'sort by name', async ({ scope, anon }) => {
    const { user } = await scope.favoritedInOrder('c', 'A', 'b');
    const list = (await anon.api.users.favorites(user.username, { sort: 'name' })).expectStatus(200).json;
    assert.deepEqual(pluck(list.items, 'name'), ['A', 'b', 'c']);
  });

  testCase('N1', 'unknown user', async ({ anon, missing }) => {
    (await anon.api.users.favorites(missing)).expectError(404, 'not_found');
  });

  testCase('I1', 'unknown sort', async ({ anon, owner }) => {
    (await anon.api.users.favorites(owner.username, { sort: 'bogus' })).expectError(422, 'invalid_sort');
  });

  testCase('E1', 'no favorites', async ({ scope, anon }) => {
    const fresh = await scope.user();
    const list = (await anon.api.users.favorites(fresh.username)).expectStatus(200).json;
    assert.deepEqual(list.items, []);
  });
});

endpoint('T-USR-04', 'GET /users/{username}/followers', () => {
  testCase('H1', 'who follows a user, newest first', async ({ anon, owner, editor, stranger }) => {
    const page = (await anon.api.users.followers(owner.username, { limit: 100 }))
      .expectStatus(200)
      .expectSchema('user-card-page')
      .expectPaged(100, 0).json;
    const names = pluck(page.items, 'username');
    assertIncludes(names, stranger.username);
    assertIncludes(names, editor.username);
    assert.ok(names.indexOf(stranger.username) < names.indexOf(editor.username), 'stranger (newer) comes first');
  });

  testCase('N1', 'unknown user', async ({ anon, missing }) => {
    (await anon.api.users.followers(missing)).expectError(404, 'not_found');
  });

  testCase('I1', 'paging out of range', async ({ anon, owner }) => {
    (await anon.api.users.followers(owner.username, { limit: 101 })).expectError(422, 'validation_failed');
  });

  testCase('E1', 'no followers', async ({ scope, anon }) => {
    const fresh = await scope.user();
    (await anon.api.users.followers(fresh.username)).expectEmptyPage();
  });
});

endpoint('T-USR-05', 'GET /users/{username}/following', () => {
  testCase('H1', 'whom a user follows', async ({ anon, owner, stranger }) => {
    const page = (await anon.api.users.following(stranger.username))
      .expectStatus(200)
      .expectSchema('user-card-page')
      .expectPaged().json;
    assertIncludes(pluck(page.items, 'username'), owner.username);
  });

  testCase('N1', 'unknown user', async ({ anon, missing }) => {
    (await anon.api.users.following(missing)).expectError(404, 'not_found');
  });

  testCase('I1', 'paging out of range', async ({ anon, owner }) => {
    (await anon.api.users.following(owner.username, { offset: -1 })).expectError(422, 'validation_failed');
  });

  testCase('E1', 'follows nobody', async ({ scope, anon }) => {
    const fresh = await scope.user();
    (await anon.api.users.following(fresh.username)).expectEmptyPage();
  });
});
