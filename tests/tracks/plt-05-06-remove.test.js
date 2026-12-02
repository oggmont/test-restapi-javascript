// T-PLT-05 DELETE /playlists/{id}/tracks/{position} · T-PLT-06 DELETE /playlists/{id}/tracks?track_id=
// Auth: owner, editor · Covers: PLT-10 to PLT-13 · Data: pl_fresh ({t1}, {t2}, {t3}); for T-PLT-06
// pl_dup with {t1}, {t2}, {t1}, {t3}
import assert from 'node:assert/strict';
import { assertTrackOrder } from '#src/assertions.js';
import { MISSING_ID, STALE_ETAG } from '#src/fixtures/constants.js';
import { endpoint, testCase } from '#src/runner/cases.js';

async function removeAt(caller, playlist, position, options = {}) {
  const etag = await playlist.etag();
  return { etag, res: await caller.api.tracks.removeAt(playlist.id, position, { ifMatch: etag, ...options }) };
}

async function removeTrack(caller, playlist, trackId, options = {}) {
  const etag = await playlist.etag();
  return { etag, res: await caller.api.tracks.removeTrack(playlist.id, trackId, { ifMatch: etag, ...options }) };
}

endpoint('T-PLT-05', 'DELETE /playlists/{id}/tracks/{position}', () => {
  testCase('H1', 'remove the first entry', async ({ scope, owner, catalog }) => {
    const playlist = await scope.sharedPlaylist();
    const { etag, res } = await removeAt(owner, playlist, 1);
    const body = res.expectStatus(200).expectSchema('entry-removed').expectNewEtag(etag).json;
    assert.deepEqual(body.removed, { position: 1, track_id: catalog.t1 });
    assertTrackOrder((await owner.api.tracks.list(playlist.id)).json, [catalog.t2, catalog.t3]);
  });

  testCase('H2', 'an editor removes', async ({ scope, editor }) => {
    const playlist = await scope.sharedPlaylist();
    (await removeAt(editor, playlist, 3)).res.expectStatus(200);
  });

  testCase('P2', 'no If-Match', async ({ scope, owner }) => {
    const playlist = await scope.sharedPlaylist();
    (await owner.api.tracks.removeAt(playlist.id, 1)).expectError(428, 'precondition_required');
  });

  testCase('P1', 'stale version', async ({ scope, owner }) => {
    const playlist = await scope.sharedPlaylist();
    (await removeAt(owner, playlist, 1, { ifMatch: STALE_ETAG })).res.expectError(412, 'precondition_failed');
  });

  testCase('F1', "a viewer can't remove", async ({ scope, viewer }) => {
    const playlist = await scope.sharedPlaylist();
    (await removeAt(viewer, playlist, 1)).res.expectError(403, 'forbidden');
  });

  testCase('N2', 'stranger, private', async ({ scope, stranger }) => {
    const playlist = await scope.sharedPlaylist();
    (await removeAt(stranger, playlist, 1)).res.expectError(404);
  });

  testCase('N1', 'no entry at that position', async ({ scope, owner }) => {
    const playlist = await scope.sharedPlaylist();
    (await removeAt(owner, playlist, 9)).res.expectError(404, 'not_found');
  });

  testCase('N1b', 'unknown playlist', async ({ owner }) => {
    (await owner.api.tracks.removeAt(MISSING_ID, 1, { ifMatch: '"1"' })).expectError(404);
  });

  testCase('I1', 'wrong type', async ({ scope, owner }) => {
    const playlist = await scope.sharedPlaylist();
    (await removeAt(owner, playlist, 'abc')).res.expectError(400, 'bad_request');
  });

  testCase('U1', 'no token', async ({ anon, plPublic }) => {
    (await anon.api.tracks.removeAt(plPublic.id, 1, { ifMatch: await plPublic.etag() })).expectError(
      401,
      'unauthorized',
    );
  });
});

endpoint('T-PLT-06', 'DELETE /playlists/{id}/tracks?track_id=', () => {
  /** pl_dup: {t1}, {t2}, {t1}, {t3} */
  const dup = ({ scope, catalog: { t1, t2, t3 } }) => scope.sharedPlaylist({ tracks: [t1, t2, t1, t3] });

  testCase('H1', 'remove both occurrences', async (ctx) => {
    const { owner, catalog } = ctx;
    const playlist = await dup(ctx);
    const { etag, res } = await removeTrack(owner, playlist, catalog.t1);
    assert.equal(res.expectStatus(200).expectSchema('track-removed').expectNewEtag(etag).json.removed, 2);
    assertTrackOrder((await owner.api.tracks.list(playlist.id)).json, [catalog.t2, catalog.t3]);
  });

  // Q-T-03: 200 with removed 0 until the contract says otherwise.
  testCase('H2', 'a track that is not in the playlist', async (ctx) => {
    const playlist = await dup(ctx);
    const { res } = await removeTrack(ctx.owner, playlist, ctx.catalog.t5);
    assert.equal(res.expectStatus(200).json.removed, 0);
  });

  testCase('P2', 'no If-Match', async (ctx) => {
    const playlist = await dup(ctx);
    (await ctx.owner.api.tracks.removeTrack(playlist.id, ctx.catalog.t1)).expectError(428, 'precondition_required');
  });

  testCase('P1', 'stale version', async (ctx) => {
    const playlist = await dup(ctx);
    (await removeTrack(ctx.owner, playlist, ctx.catalog.t1, { ifMatch: STALE_ETAG })).res.expectError(
      412,
      'precondition_failed',
    );
  });

  testCase('F1', "a viewer can't remove", async (ctx) => {
    const playlist = await dup(ctx);
    (await removeTrack(ctx.viewer, playlist, ctx.catalog.t1)).res.expectError(403, 'forbidden');
  });

  testCase('N2', 'stranger, private', async (ctx) => {
    const playlist = await dup(ctx);
    (await removeTrack(ctx.stranger, playlist, ctx.catalog.t1)).res.expectError(404);
  });

  testCase('I1', 'wrong type', async (ctx) => {
    const playlist = await dup(ctx);
    (await removeTrack(ctx.owner, playlist, 'abc')).res.expectError(400, 'bad_request');
  });

  testCase('I2', 'not positive', async (ctx) => {
    const playlist = await dup(ctx);
    (await removeTrack(ctx.owner, playlist, 0)).res.expectError(422);
  });

  testCase('E1', 'empty parameter', async (ctx) => {
    const playlist = await dup(ctx);
    (await removeTrack(ctx.owner, playlist, '')).res.expectError(400, 'bad_request');
  });

  testCase('U1', 'no token', async ({ anon, plPublic, catalog }) => {
    (await anon.api.tracks.removeTrack(plPublic.id, catalog.t1, { ifMatch: await plPublic.etag() })).expectError(
      401,
      'unauthorized',
    );
  });
});
