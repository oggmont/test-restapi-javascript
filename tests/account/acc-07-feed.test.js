// T-ACC-07 GET /me/feed · Auth: ✓ · Covers: ACC-19
// Data: pl_fresh owned by owner, editor as editor. The viewer here is a fresh user rather than the
// shared fixture viewer, whose feed other tests change concurrently (docs/FINDINGS.md, test data).
import assert from 'node:assert/strict';
import { assertSorted, pluck } from '#src/assertions.js';
import { endpoint, testCase } from '#src/runner/cases.js';

endpoint('T-ACC-07', 'GET /me/feed', () => {
  testCase('H1', 'entries of a playlist the caller collaborates on', async ({ scope, owner, editor, catalog }) => {
    const playlist = await scope.playlist(owner);
    const reader = await scope.user('v');
    (await owner.api.collaborators.set(playlist.id, editor.username, { role: 'editor' })).expectStatus(201);
    (await owner.api.collaborators.set(playlist.id, reader.username, { role: 'viewer' })).expectStatus(201);
    const etag = await playlist.etag();
    (await editor.api.tracks.add(playlist.id, { track_ids: [catalog.t4] }, { ifMatch: etag })).expectStatus(201);

    const feed = (await reader.api.account.feed()).expectStatus(200).expectSchema('feed-page').json;
    const newest = feed.items[0];
    assert.equal(newest?.playlist.playlist_id, playlist.id, 'the newest item is in the playlist');
    assert.equal(newest?.track.track_id, catalog.t4, 'the newest item is {t4}');
    assertSorted(pluck(feed.items, 'added_at'), { descending: true, text: false, what: 'added_at' });
  });

  testCase('H2', 'entries of a followed playlist', async ({ scope, plPublic }) => {
    const fresh = await scope.user();
    await scope.favorite(fresh, plPublic);
    const feed = (await fresh.api.account.feed()).expectStatus(200).json;
    assert.ok(
      feed.items.some((i) => i.playlist.playlist_id === plPublic.id),
      "the feed contains pl_public's entries",
    );
  });

  testCase('I1', 'paging out of range', async ({ stranger }) => {
    (await stranger.api.account.feed({ limit: 101 })).expectError(422, 'validation_failed');
  });

  testCase('E1', 'empty feed', async ({ scope }) => {
    const fresh = await scope.user();
    const feed = (await fresh.api.account.feed()).expectStatus(200).json;
    assert.deepEqual(feed.items, []);
  });

  testCase('U1', 'no token', async ({ anon }) => {
    (await anon.api.account.feed()).expectError(401, 'unauthorized');
  });
});
