// T-ACC-03 PATCH /me · Auth: ✓ · Covers: ACC-10 to ACC-14, GEN-13 · Data: fresh
import assert from 'node:assert/strict';
import { checkEach } from '#src/assertions.js';
import { text } from '#src/fixtures/constants.js';
import { endpoint, testCase } from '#src/runner/cases.js';

endpoint('T-ACC-03', 'PATCH /me', () => {
  testCase('H1', 'change the bio', async ({ scope }) => {
    const fresh = await scope.user();
    const before = (await fresh.api.account.me()).json;
    const res = (await fresh.api.account.update({ bio: 'Road trips and boleros.' }))
      .expectStatus(200)
      .expectSchema('my-profile');
    assert.equal(res.json.bio, 'Road trips and boleros.');
    assert.equal(res.json.display_name, before.display_name, 'display_name unchanged');
    assert.equal((await fresh.api.account.me()).json.bio, 'Road trips and boleros.');
  });

  testCase('H2', 'change several fields', async ({ scope }) => {
    const fresh = await scope.user();
    const changes = { display_name: 'Ana Q.', avatar_url: 'https://example.com/a.png', country_code: 'mx' };
    const me = (await fresh.api.account.update(changes)).expectStatus(200).json;
    assert.equal(me.display_name, 'Ana Q.');
    assert.equal(me.avatar_url, 'https://example.com/a.png');
    assert.equal(me.country_code, 'MX');
  });

  testCase('H3', 'null clears a nullable field', async ({ scope }) => {
    const fresh = await scope.user();
    (await fresh.api.account.update({ bio: 'something' })).expectStatus(200);
    assert.equal((await fresh.api.account.update({ bio: null })).expectStatus(200).json.bio, null);
  });

  testCase('I1', "username can't change", async ({ scope, run }) => {
    const fresh = await scope.user();
    (await fresh.api.account.update({ username: `t${run}.new` })).expectError(422, 'username_immutable');
  });

  testCase('I2', 'avatar_url not http(s)', async ({ scope }) => {
    const fresh = await scope.user();
    (await fresh.api.account.update({ avatar_url: 'ftp://example.com/a.png' })).expectInvalid('avatar_url');
  });

  testCase('I3', 'too long', async ({ scope }) => {
    const fresh = await scope.user();
    await checkEach(
      [
        ['display_name', text.x(81)],
        ['bio', text.x(2001)],
      ],
      async ([field, value]) => (await fresh.api.account.update({ [field]: value })).expectInvalid(field),
    );
  });

  testCase('I4', 'unknown country', async ({ scope }) => {
    const fresh = await scope.user();
    (await fresh.api.account.update({ country_code: 'ZZ' })).expectError(422, 'unknown_country');
  });

  testCase('I5', 'malformed JSON', async ({ scope }) => {
    const fresh = await scope.user();
    (await fresh.api.account.update(undefined, { raw: '{"bio": ' })).expectError(400, 'bad_request');
  });

  testCase('E1', 'blank or null display name', async ({ scope }) => {
    const fresh = await scope.user();
    await checkEach(['  ', null], async (display_name) =>
      (await fresh.api.account.update({ display_name })).expectInvalid('display_name'),
    );
  });

  // Q-T-01: 200 and unchanged until the contract says otherwise.
  testCase('E2', 'empty object', async ({ scope }) => {
    const fresh = await scope.user();
    const before = (await fresh.api.account.me()).json;
    const after = (await fresh.api.account.update({})).expectStatus(200).json;
    for (const field of ['display_name', 'bio', 'country_code', 'avatar_url']) {
      assert.equal(after[field], before[field], `${field} unchanged`);
    }
  });

  testCase('E3', 'no body', async ({ scope }) => {
    const fresh = await scope.user();
    (await fresh.api.account.update(undefined, { noBody: true })).expectError(400, 'bad_request');
  });

  testCase('U1', 'no token', async ({ anon }) => {
    (await anon.api.account.update({ bio: 'x' })).expectError(401, 'unauthorized');
  });
});
