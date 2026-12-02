// T-ACC-01 POST /users (sign up) · Auth: – · Covers: ACC-03 to ACC-08, AUTH-20 · Data: new usernames t{run}.s<n>
// A sign-up the API accepts is deleted after the test by the scope's tracker, even when it should
// have been refused.
import assert from 'node:assert/strict';
import { checkEach } from '#src/assertions.js';
import { text } from '#src/fixtures/constants.js';
import { endpoint, testCase } from '#src/runner/cases.js';

/** A valid sign-up body for `account`, with `changes` applied. */
const body = (account, changes = {}) => ({
  username: account.username,
  display_name: 'Sofía López',
  email: account.email,
  password: account.password,
  country_code: 'ES',
  ...changes,
});

endpoint('T-ACC-01', 'POST /users', () => {
  testCase('H1', 'sign up with every field', async ({ scope, anon }) => {
    const account = scope.account();
    const res = (await anon.api.account.signUp(body(account)))
      .expectStatus(201)
      .expectSchema('user-profile')
      .expectLocation(`/api/v1/users/${account.username}`);
    const u = res.json;
    assert.equal(u.username, account.username);
    assert.equal(u.display_name, 'Sofía López');
    assert.equal(u.country_code, 'ES');
    assert.equal(u.bio, null);
    assert.equal(u.avatar_url, null);
    assert.equal(u.is_verified, false);
    assert.equal(u.follower_count, 0);
    assert.equal(u.following_count, 0);
    assert.ok(u.user_id && u.created_at, 'user_id and created_at');
  });

  testCase('H2', 'without a country', async ({ scope, anon }) => {
    const { country_code, ...rest } = body(scope.account());
    assert.ok(country_code);
    const res = (await anon.api.account.signUp(rest)).expectStatus(201);
    assert.equal(res.json.country_code, null);
  });

  testCase('H3', 'lower-case country is stored upper case', async ({ scope, anon }) => {
    const res = (await anon.api.account.signUp(body(scope.account(), { country_code: 'es' }))).expectStatus(201);
    assert.equal(res.json.country_code, 'ES');
  });

  testCase('H4', 'the new account can log in', async ({ scope, anon }) => {
    const account = scope.account();
    (await anon.api.account.signUp(body(account))).expectStatus(201);
    (await anon.api.auth.login({ username: account.username, password: account.password })).expectStatus(200);
  });

  testCase('I1', 'username with invalid characters', async ({ scope, anon }) => {
    (await anon.api.account.signUp(body(scope.account(), { username: 'Bad Name!' }))).expectInvalid('username');
  });

  testCase('I2', 'username too short / too long', async ({ scope, anon }) => {
    await checkEach(['ab', text.x(31)], async (username) =>
      (await anon.api.account.signUp(body(scope.account(), { username }))).expectInvalid('username'),
    );
  });

  testCase('I3', 'invalid email', async ({ scope, anon }) => {
    (await anon.api.account.signUp(body(scope.account(), { email: 'not-an-email' }))).expectInvalid('email');
  });

  testCase('I4', 'unknown country', async ({ scope, anon }) => {
    (await anon.api.account.signUp(body(scope.account(), { country_code: 'ZZ' }))).expectError(422, 'unknown_country');
  });

  // D-T-01: the design names weak_password, the API validation_failed; only status and field are asserted.
  testCase('I5', 'password too short', async ({ scope, anon }) => {
    (await anon.api.account.signUp(body(scope.account(), { password: 'Short-1' }))).expectError(422, undefined, {
      fields: ['password'],
    });
  });

  testCase('I6', 'password over 72 bytes but not 72 characters', async ({ scope, anon }) => {
    const password = text.e(37); // 74 bytes in UTF-8
    (await anon.api.account.signUp(body(scope.account(), { password }))).expectError(422, 'password_too_long');
  });

  testCase('I7', 'display_name over 80 characters', async ({ scope, anon }) => {
    (await anon.api.account.signUp(body(scope.account(), { display_name: text.x(81) }))).expectInvalid('display_name');
  });

  testCase('I8', 'malformed JSON', async ({ anon }) => {
    (await anon.api.account.signUp(undefined, { raw: '{"username": ' })).expectError(400, 'bad_request');
  });

  testCase('C1', 'username taken', async ({ scope, anon }) => {
    const first = scope.account();
    (await anon.api.account.signUp(body(first))).expectStatus(201);
    const other = scope.account();
    (await anon.api.account.signUp(body(other, { username: first.username }))).expectError(409, 'username_taken');
  });

  testCase('C2', 'email taken', async ({ scope, anon }) => {
    const first = scope.account();
    (await anon.api.account.signUp(body(first))).expectStatus(201);
    (await anon.api.account.signUp(body(scope.account(), { email: first.email }))).expectError(409, 'email_taken');
  });

  testCase('E1', 'empty object', async ({ anon }) => {
    (await anon.api.account.signUp({})).expectInvalid(['username', 'display_name', 'email', 'password']);
  });

  testCase('E2', 'blank strings', async ({ anon }) => {
    const blank = { username: '', display_name: '', email: '', password: '' };
    (await anon.api.account.signUp(blank)).expectError(422, 'validation_failed');
  });

  testCase('E3', 'no body', async ({ anon }) => {
    (await anon.api.account.signUp(undefined, { noBody: true })).expectError(400, 'bad_request');
  });
});
