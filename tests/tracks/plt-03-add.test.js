// T-PLT-03 POST /playlists/{id}/tracks (add) · Auth: owner, editor · Covers: PLT-02, PLT-05 to PLT-08, G-03
// Data: pl_fresh (owner's, editor as editor, viewer as viewer, {t1} {t2} {t3}). Every write sends a
// current If-Match unless the case is about If-Match; after each one, positions are 1..n and the
// ETag changed (§9.5).
import assert from 'node:assert/strict';
import { assertTrackOrder, checkEach } from '#src/assertions.js';
import { MISSING_ID, PLAYLIST_LIMIT, STALE_ETAG } from '#src/fixtures/constants.js';
import { endpoint, testCase } from '#src/runner/cases.js';

/** Add `body` to `playlist` as `caller` with the playlist's current ETag. */
async function add(caller, playlist, body) {
  const etag = await playlist.etag();
  return { etag, res: await caller.api.tracks.add(playlist.id, body, { ifMatch: etag }) };
}

endpoint('T-PLT-03', 'POST /playlists/{id}/tracks', () => {
  testCase('H1', 'append', async ({ scope, owner, catalog }) => {
    const playlist = await scope.sharedPlaylist();
    const { etag, res } = await add(owner, playlist, { track_ids: [catalog.t4] });
    const body = res.expectStatus(201).expectSchema('tracks-added').expectNewEtag(etag).json;
    assert.deepEqual(body.added, [{ position: 4, track_id: catalog.t4, added_by: owner.username }]);
    assert.ok(Number.isInteger(body.version), 'version');
    assertTrackOrder((await owner.api.tracks.list(playlist.id)).json, [...catalog.t123, catalog.t4]);
  });

  testCase('H2', 'insert at a position', async ({ scope, owner, catalog }) => {
    const playlist = await scope.sharedPlaylist();
    const { etag, res } = await add(owner, playlist, { track_ids: [catalog.t4, catalog.t5], position: 2 });
    res.expectStatus(201).expectNewEtag(etag);
    const { t1, t2, t3, t4, t5 } = catalog;
    assertTrackOrder((await owner.api.tracks.list(playlist.id)).json, [t1, t4, t5, t2, t3]);
  });

  testCase('H3', 'an editor adds', async ({ scope, editor, catalog }) => {
    const playlist = await scope.sharedPlaylist();
    const { res } = await add(editor, playlist, { track_ids: [catalog.t4] });
    assert.equal(res.expectStatus(201).json.added[0].added_by, editor.username);
  });

  testCase('H4', 'the same track twice (PLT-01)', async ({ scope, owner, catalog }) => {
    const playlist = await scope.sharedPlaylist();
    (await add(owner, playlist, { track_ids: [catalog.t1] })).res.expectStatus(201);
    assertTrackOrder((await owner.api.tracks.list(playlist.id)).json, [...catalog.t123, catalog.t1]);
  });

  testCase('P2', 'no If-Match', async ({ scope, owner, catalog }) => {
    const playlist = await scope.sharedPlaylist();
    (await owner.api.tracks.add(playlist.id, { track_ids: [catalog.t4] })).expectError(428, 'precondition_required');
  });

  testCase('P1', 'stale version: nothing added', async ({ scope, owner, catalog }) => {
    const playlist = await scope.sharedPlaylist();
    (await owner.api.tracks.add(playlist.id, { track_ids: [catalog.t4] }, { ifMatch: STALE_ETAG })).expectError(
      412,
      'precondition_failed',
    );
    assert.deepEqual(await playlist.trackIds(), catalog.t123);
  });

  testCase('P3', 'weak tag', async ({ scope, owner, catalog }) => {
    const playlist = await scope.sharedPlaylist();
    const ifMatch = await playlist.weakEtag();
    (await owner.api.tracks.add(playlist.id, { track_ids: [catalog.t4] }, { ifMatch })).expectError(412);
  });

  testCase('F1', "a viewer can't add", async ({ scope, viewer, catalog }) => {
    const playlist = await scope.sharedPlaylist();
    (await add(viewer, playlist, { track_ids: [catalog.t4] })).res.expectError(403, 'forbidden');
  });

  testCase(
    'F1b',
    'stranger, public playlist',
    { lock: 'owner-favorites' },
    async ({ scope, owner, stranger, catalog }) => {
      const playlist = await scope.favorite(owner, await scope.sharedPlaylist());
      (await add(stranger, playlist, { track_ids: [catalog.t4] })).res.expectError(403, 'forbidden');
    },
  );

  testCase('N2', 'stranger, private playlist', async ({ scope, stranger, catalog }) => {
    const playlist = await scope.sharedPlaylist();
    (await add(stranger, playlist, { track_ids: [catalog.t4] })).res.expectError(404);
  });

  testCase('N1', 'unknown playlist', async ({ owner, catalog }) => {
    (await owner.api.tracks.add(MISSING_ID, { track_ids: [catalog.t4] }, { ifMatch: '"1"' })).expectError(
      404,
      'not_found',
    );
  });

  testCase('I1', 'unknown track', async ({ scope, owner }) => {
    const playlist = await scope.sharedPlaylist();
    (await add(owner, playlist, { track_ids: [MISSING_ID] })).res.expectError(422, 'unknown_track');
  });

  testCase('I2', 'position past the end', async ({ scope, owner, catalog }) => {
    const playlist = await scope.sharedPlaylist();
    (await add(owner, playlist, { track_ids: [catalog.t4], position: 5 })).res.expectError(422, 'invalid_position');
  });

  testCase('I3', 'not positive', async ({ scope, owner, catalog }) => {
    const playlist = await scope.sharedPlaylist();
    await checkEach([{ track_ids: [0] }, { track_ids: [catalog.t4], position: 0 }], async (body) =>
      (await add(owner, playlist, body)).res.expectError(422),
    );
  });

  testCase('I4', 'wrong type', async ({ scope, owner }) => {
    const playlist = await scope.sharedPlaylist();
    (await add(owner, playlist, { track_ids: 'abc' })).res.expectError(400, 'bad_request');
  });

  testCase('I5', 'malformed JSON', async ({ scope, owner }) => {
    const playlist = await scope.sharedPlaylist();
    const ifMatch = await playlist.etag();
    (await owner.api.tracks.add(playlist.id, undefined, { raw: '{"track_ids": ', ifMatch })).expectError(
      400,
      'bad_request',
    );
  });

  testCase('L1', 'the playlist would pass 20', async ({ scope, owner, catalog }) => {
    const playlist = await scope.sharedPlaylist({ tracks: catalog.tMany.slice(0, PLAYLIST_LIMIT) });
    const { etag, res } = await add(owner, playlist, { track_ids: [catalog.tMany[20]] });
    res.expectError(422, 'playlist_full');
    assert.ok(res.errorFields[0]?.startsWith('track_ids'), 'details[0].field is track_ids');
    assert.equal(await playlist.etag(), etag, 'version unchanged');
  });

  testCase('L2', 'partly fits: nothing is added', async ({ scope, owner, catalog }) => {
    const playlist = await scope.sharedPlaylist({ tracks: catalog.tMany.slice(0, 18) });
    (await add(owner, playlist, { track_ids: catalog.tMany.slice(18, 21) })).res.expectError(422, 'playlist_full');
    assert.equal((await playlist.trackIds()).length, 18, 'still 18 entries');
  });

  testCase('L3', 'more than 20 in one request', async ({ scope, owner, catalog }) => {
    const playlist = await scope.sharedPlaylist({ tracks: [] });
    (await add(owner, playlist, { track_ids: catalog.tMany })).res.expectError(422);
  });

  testCase('E1', 'empty object', async ({ scope, owner }) => {
    const playlist = await scope.sharedPlaylist();
    (await add(owner, playlist, {})).res.expectError(422, undefined, { fields: ['track_ids'] });
  });

  testCase('E2', 'empty list', async ({ scope, owner }) => {
    const playlist = await scope.sharedPlaylist();
    (await add(owner, playlist, { track_ids: [] })).res.expectError(422, undefined, { fields: ['track_ids'] });
  });

  testCase('E3', 'no body', async ({ scope, owner }) => {
    const playlist = await scope.sharedPlaylist();
    const ifMatch = await playlist.etag();
    (await owner.api.tracks.add(playlist.id, undefined, { noBody: true, ifMatch })).expectError(400, 'bad_request');
  });

  testCase('U1', 'no token', async ({ anon, plPublic, catalog }) => {
    (
      await anon.api.tracks.add(plPublic.id, { track_ids: [catalog.t4] }, { ifMatch: await plPublic.etag() })
    ).expectError(401, 'unauthorized');
  });
});
