// T-PLT-04 POST /playlists/{id}/tracks/move (reorder) · Auth: owner, editor · Covers: PLT-09, PLT-12, PLT-14
// Data: pl_fresh with {t1}…{t5}
import assert from 'node:assert/strict';
import { assertTrackOrder, checkEach } from '#src/assertions.js';
import { MISSING_ID, STALE_ETAG } from '#src/fixtures/constants.js';
import { endpoint, testCase } from '#src/runner/cases.js';

/** pl_fresh with five tracks. */
const fivePlaylist = ({ scope, catalog }) => scope.sharedPlaylist({ tracks: catalog.tracks });

async function move(caller, playlist, body, options = {}) {
  const etag = await playlist.etag();
  return { etag, res: await caller.api.tracks.move(playlist.id, body, { ifMatch: etag, ...options }) };
}

endpoint('T-PLT-04', 'POST /playlists/{id}/tracks/move', () => {
  testCase('H1', 'move up', async (ctx) => {
    const { owner, catalog } = ctx;
    const playlist = await fivePlaylist(ctx);
    const { etag, res } = await move(owner, playlist, { from: 5, to: 2 });
    res.expectStatus(200).expectSchema('track-moved').expectNewEtag(etag);
    const { t1, t2, t3, t4, t5 } = catalog;
    assertTrackOrder((await owner.api.tracks.list(playlist.id)).json, [t1, t5, t2, t3, t4]);
  });

  testCase('H2', 'move down', async (ctx) => {
    const { owner, catalog } = ctx;
    const playlist = await fivePlaylist(ctx);
    (await move(owner, playlist, { from: 1, to: 3 })).res.expectStatus(200);
    const { t1, t2, t3, t4, t5 } = catalog;
    assertTrackOrder((await owner.api.tracks.list(playlist.id)).json, [t2, t3, t1, t4, t5]);
  });

  testCase('H3', 'an editor moves', async (ctx) => {
    const playlist = await fivePlaylist(ctx);
    (await move(ctx.editor, playlist, { from: 1, to: 2 })).res.expectStatus(200);
  });

  testCase('H4', 'same position', async (ctx) => {
    const playlist = await fivePlaylist(ctx);
    (await move(ctx.owner, playlist, { from: 2, to: 2 })).res.expectStatus(200);
    assert.deepEqual(await playlist.trackIds(), ctx.catalog.tracks, 'order unchanged');
  });

  testCase('P2', 'no If-Match', async (ctx) => {
    const playlist = await fivePlaylist(ctx);
    (await ctx.owner.api.tracks.move(playlist.id, { from: 1, to: 2 })).expectError(428, 'precondition_required');
  });

  testCase('P1', 'stale version', async (ctx) => {
    const playlist = await fivePlaylist(ctx);
    (await move(ctx.owner, playlist, { from: 1, to: 2 }, { ifMatch: STALE_ETAG })).res.expectError(
      412,
      'precondition_failed',
    );
  });

  testCase('F1', "a viewer can't move", async (ctx) => {
    const playlist = await fivePlaylist(ctx);
    (await move(ctx.viewer, playlist, { from: 1, to: 2 })).res.expectError(403, 'forbidden');
  });

  testCase('N2', 'stranger, private', async (ctx) => {
    const playlist = await fivePlaylist(ctx);
    (await move(ctx.stranger, playlist, { from: 1, to: 2 })).res.expectError(404);
  });

  testCase('N1', 'unknown playlist', async ({ owner }) => {
    (await owner.api.tracks.move(MISSING_ID, { from: 1, to: 2 }, { ifMatch: '"1"' })).expectError(404);
  });

  testCase('I1', 'no entry at from', async (ctx) => {
    const playlist = await fivePlaylist(ctx);
    (await move(ctx.owner, playlist, { from: 9, to: 1 })).res.expectError(422, 'invalid_position', {
      fields: ['from'],
    });
  });

  testCase('I2', 'to out of range', async (ctx) => {
    const playlist = await fivePlaylist(ctx);
    (await move(ctx.owner, playlist, { from: 1, to: 9 })).res.expectError(422, 'invalid_position', { fields: ['to'] });
  });

  testCase('I3', 'not positive', async (ctx) => {
    const playlist = await fivePlaylist(ctx);
    (await move(ctx.owner, playlist, { from: 0, to: 1 })).res.expectError(422);
  });

  testCase('I4', 'wrong type, malformed', async (ctx) => {
    const playlist = await fivePlaylist(ctx);
    await checkEach([{ json: { from: 'x', to: 1 } }, { raw: '{"from": ' }], async ({ json, raw }) =>
      (await move(ctx.owner, playlist, json, raw ? { raw } : {})).res.expectError(400, 'bad_request'),
    );
  });

  testCase('E1', 'empty object', async (ctx) => {
    const playlist = await fivePlaylist(ctx);
    (await move(ctx.owner, playlist, {})).res.expectError(422, undefined, { fields: ['from', 'to'] });
  });

  testCase('E2', 'no body', async (ctx) => {
    const playlist = await fivePlaylist(ctx);
    (await move(ctx.owner, playlist, undefined, { noBody: true })).res.expectError(400, 'bad_request');
  });

  testCase('U1', 'no token', async ({ anon, plPublic }) => {
    (await anon.api.tracks.move(plPublic.id, { from: 1, to: 2 }, { ifMatch: await plPublic.etag() })).expectError(
      401,
      'unauthorized',
    );
  });
});
