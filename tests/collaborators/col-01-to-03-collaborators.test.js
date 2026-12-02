// T-COL-01 GET · T-COL-02 PUT · T-COL-03 DELETE /playlists/{id}/collaborators[/{username}]
// Auth: owner and collaborators (list), owner (add), owner or the collaborator themselves (remove)
// Covers: COL-01 to COL-07 · Data: pl_shared, pl_public, pl_private, pl_fresh (owner's, editor, viewer)
import assert from 'node:assert/strict';
import { assertExcludes, checkEach, pluck } from '#src/assertions.js';
import { MISSING_ID } from '#src/fixtures/constants.js';
import { endpoint, testCase } from '#src/runner/cases.js';

const roles = (list) => Object.fromEntries(list.items.map((c) => [c.username, c.role]));

endpoint('T-COL-01', 'GET /playlists/{id}/collaborators', () => {
  testCase('H1', 'the owner lists collaborators', async ({ owner, editor, viewer, plShared }) => {
    const list = (await owner.api.collaborators.list(plShared.id))
      .expectStatus(200)
      .expectSchema('collaborator-list').json;
    assert.deepEqual(roles(list), { [editor.username]: 'editor', [viewer.username]: 'viewer' });
    assert.ok(
      list.items.every((c) => c.display_name && c.added_at),
      'each has display_name and added_at',
    );
  });

  testCase('H2', 'collaborators can list them', async ({ owner, editor, viewer, plShared }) => {
    const expected = roles((await owner.api.collaborators.list(plShared.id)).json);
    await checkEach([editor, viewer], async (caller) =>
      assert.deepEqual(roles((await caller.api.collaborators.list(plShared.id)).expectStatus(200).json), expected),
    );
  });

  testCase('F1', 'stranger on a public playlist', async ({ stranger, plPublic }) => {
    (await stranger.api.collaborators.list(plPublic.id)).expectError(403, 'forbidden');
  });

  testCase('N2', 'stranger on a private playlist', async ({ stranger, plShared }) => {
    (await stranger.api.collaborators.list(plShared.id)).expectError(404);
  });

  testCase('N1', 'unknown playlist', async ({ owner }) => {
    (await owner.api.collaborators.list(MISSING_ID)).expectError(404);
  });

  testCase('I1', 'wrong type', async ({ owner }) => {
    (await owner.api.collaborators.list('abc')).expectError(400, 'bad_request');
  });

  testCase('E1', 'no collaborators', async ({ owner, plPrivate }) => {
    assert.deepEqual((await owner.api.collaborators.list(plPrivate.id)).expectStatus(200).json.items, []);
  });

  testCase('U1', 'no token', { knownIssue: 'F-06' }, async ({ anon, plShared }) => {
    (await anon.api.collaborators.list(plShared.id)).expectError(401, 'unauthorized');
  });
});

endpoint('T-COL-02', 'PUT /playlists/{id}/collaborators/{username}', () => {
  testCase('H1', 'add a viewer', async ({ scope, owner, stranger }) => {
    const playlist = await scope.sharedPlaylist();
    const added = (await owner.api.collaborators.set(playlist.id, stranger.username, { role: 'viewer' }))
      .expectStatus(201)
      .expectSchema('collaborator').json;
    assert.equal(added.role, 'viewer');
    assert.equal(roles((await owner.api.collaborators.list(playlist.id)).json)[stranger.username], 'viewer');
    (await stranger.api.playlists.read(playlist.id)).expectStatus(200);
  });

  testCase('H2', 'change the role', async ({ scope, owner, stranger }) => {
    const playlist = await scope.sharedPlaylist();
    (await owner.api.collaborators.set(playlist.id, stranger.username, { role: 'viewer' })).expectStatus(201);
    const changed = (
      await owner.api.collaborators.set(playlist.id, stranger.username, { role: 'editor' })
    ).expectStatus(200);
    assert.equal(changed.json.role, 'editor');
  });

  testCase('H3', 'the same role again', async ({ scope, owner, editor }) => {
    const playlist = await scope.sharedPlaylist();
    (await owner.api.collaborators.set(playlist.id, editor.username, { role: 'editor' })).expectStatus(200);
  });

  testCase('I1', 'invalid role', async ({ scope, owner, stranger }) => {
    const playlist = await scope.sharedPlaylist();
    await checkEach(['owner', 'admin'], async (role) =>
      (await owner.api.collaborators.set(playlist.id, stranger.username, { role })).expectError(422),
    );
  });

  testCase('I2', "the owner can't be a collaborator", async ({ scope, owner }) => {
    const playlist = await scope.sharedPlaylist();
    (await owner.api.collaborators.set(playlist.id, owner.username, { role: 'viewer' })).expectError(
      422,
      'owner_as_collaborator',
    );
  });

  testCase('I3', 'malformed JSON', async ({ scope, owner, stranger }) => {
    const playlist = await scope.sharedPlaylist();
    (await owner.api.collaborators.set(playlist.id, stranger.username, undefined, { raw: '{"role": ' })).expectError(
      400,
      'bad_request',
    );
  });

  testCase('N1', 'unknown user', async ({ scope, owner, missing }) => {
    const playlist = await scope.sharedPlaylist();
    (await owner.api.collaborators.set(playlist.id, missing, { role: 'viewer' })).expectError(404, 'not_found');
  });

  testCase('N1b', 'unknown playlist', async ({ owner, stranger }) => {
    (await owner.api.collaborators.set(MISSING_ID, stranger.username, { role: 'viewer' })).expectError(404);
  });

  testCase('F1', "an editor can't add", async ({ scope, editor, stranger }) => {
    const playlist = await scope.sharedPlaylist();
    (await editor.api.collaborators.set(playlist.id, stranger.username, { role: 'viewer' })).expectError(
      403,
      'forbidden',
    );
  });

  testCase('N2', 'stranger, private', async ({ scope, stranger }) => {
    const playlist = await scope.sharedPlaylist();
    (await stranger.api.collaborators.set(playlist.id, stranger.username, { role: 'viewer' })).expectError(404);
  });

  testCase('E1', 'empty object / blank role', async ({ scope, owner, stranger }) => {
    const playlist = await scope.sharedPlaylist();
    await checkEach([{}, { role: '' }], async (body) =>
      (await owner.api.collaborators.set(playlist.id, stranger.username, body)).expectError(422, undefined, {
        fields: ['role'],
      }),
    );
  });

  testCase('E2', 'no body', async ({ scope, owner, stranger }) => {
    const playlist = await scope.sharedPlaylist();
    (await owner.api.collaborators.set(playlist.id, stranger.username, undefined, { noBody: true })).expectError(
      400,
      'bad_request',
    );
  });

  testCase('U1', 'no token', async ({ anon, plShared, stranger }) => {
    (await anon.api.collaborators.set(plShared.id, stranger.username, { role: 'viewer' })).expectError(
      401,
      'unauthorized',
    );
  });
});

endpoint('T-COL-03', 'DELETE /playlists/{id}/collaborators/{username}', () => {
  testCase('H1', 'the owner removes a collaborator', async ({ scope, owner, viewer }) => {
    const playlist = await scope.sharedPlaylist();
    (await owner.api.collaborators.remove(playlist.id, viewer.username)).expectStatus(204);
    assertExcludes(pluck((await owner.api.collaborators.list(playlist.id)).json.items, 'username'), viewer.username);
    (await viewer.api.playlists.read(playlist.id)).expectError(404);
  });

  testCase('H2', 'a collaborator leaves', async ({ scope, editor }) => {
    const playlist = await scope.sharedPlaylist();
    (await editor.api.collaborators.remove(playlist.id, editor.username)).expectStatus(204);
  });

  testCase('H3', 'their entries stay (COL-07)', async ({ scope, owner, editor, catalog }) => {
    const playlist = await scope.sharedPlaylist();
    (
      await editor.api.tracks.add(playlist.id, { track_ids: [catalog.t4] }, { ifMatch: await playlist.etag() })
    ).expectStatus(201);
    (await owner.api.collaborators.remove(playlist.id, editor.username)).expectStatus(204);
    const entry = (await owner.api.tracks.list(playlist.id)).json.items.find((i) => i.track.track_id === catalog.t4);
    assert.equal(entry?.added_by?.username, editor.username);
  });

  testCase('F1', 'an editor removes someone else', async ({ scope, editor, viewer }) => {
    const playlist = await scope.sharedPlaylist();
    (await editor.api.collaborators.remove(playlist.id, viewer.username)).expectError(403, 'forbidden');
  });

  testCase('N1', 'unknown user', async ({ scope, owner, missing }) => {
    const playlist = await scope.sharedPlaylist();
    (await owner.api.collaborators.remove(playlist.id, missing)).expectError(404, 'not_found');
  });

  // Q-T-04: the design expects 404 until the contract says otherwise.
  testCase('N1b', "the user isn't a collaborator", { knownIssue: 'F-07' }, async ({ scope, owner, stranger }) => {
    const playlist = await scope.sharedPlaylist();
    (await owner.api.collaborators.remove(playlist.id, stranger.username)).expectError(404);
  });

  testCase('N2', 'stranger, private', async ({ scope, stranger, viewer }) => {
    const playlist = await scope.sharedPlaylist();
    (await stranger.api.collaborators.remove(playlist.id, viewer.username)).expectError(404);
  });

  testCase('I1', 'wrong type', async ({ owner, viewer }) => {
    (await owner.api.collaborators.remove('abc', viewer.username)).expectError(400, 'bad_request');
  });

  testCase('U1', 'no token', async ({ anon, plShared, viewer }) => {
    (await anon.api.collaborators.remove(plShared.id, viewer.username)).expectError(401, 'unauthorized');
  });
});
