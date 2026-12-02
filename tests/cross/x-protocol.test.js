// Cross-cutting tests (API-Test-Design.md §10): X-03 … X-07, X-10 … X-12.
// X-01, X-02, X-08 and X-09 are data-driven: x-data-driven.test.js.
import assert from 'node:assert/strict';
import { crossCase } from '#src/runner/cases.js';

crossCase('X-03', 'unknown endpoint', { knownIssue: 'F-04' }, async ({ anon }) => {
  (await anon.request('GET', '/nothing-here')).expectError(404, 'not_found');
});

crossCase('X-03b', 'unknown endpoint, with a token', async ({ stranger }) => {
  (await stranger.request('GET', '/nothing-here')).expectError(404, 'not_found');
});

crossCase('X-04', 'API versions (GEN-02)', async ({ anon }) => {
  const { origin } = anon.client;
  (await anon.request('GET', `${origin}/api/v2/artists`)).expectError(400, 'bad_request');
  (await anon.request('GET', `${origin}/api/1/artists`)).expectStatus(200);
  (await anon.request('GET', `${origin}/api/1.0/artists`)).expectStatus(200);
});

crossCase('X-05', 'wrong method', { knownIssue: 'F-04' }, async ({ anon }) => {
  (await anon.request('PUT', '/artists', { json: {} })).expectError(405, 'method_not_allowed');
});

crossCase('X-05b', 'wrong method, with a token', async ({ stranger }) => {
  (await stranger.request('PUT', '/artists', { json: {} })).expectError(405, 'method_not_allowed');
});

crossCase('X-06', 'wrong media type', async ({ stranger }) => {
  const res = await stranger.request('POST', '/playlists', { raw: 'name=x', contentType: 'text/plain' });
  res.expectError(415, 'unsupported_media_type');
});

crossCase('X-07', 'unacceptable response type', async ({ anon }) => {
  (await anon.request('GET', '/artists', { headers: { Accept: 'application/xml' } })).expectStatus(406);
});

// fetch decompresses the body for us and keeps the Content-Encoding header.
crossCase('X-10', 'compression (GEN-15)', { p3: true }, async ({ anon }) => {
  const res = await anon.request('GET', '/artists', { query: { limit: 100 }, headers: { 'Accept-Encoding': 'gzip' } });
  res.expectStatus(200).expectHeader('content-encoding', 'gzip');
});

crossCase('X-11', "CORS, the UI's origin is allowed (SEC-02)", { p3: true }, async ({ anon }) => {
  const res = await anon.request('OPTIONS', '/playlists', {
    headers: {
      Origin: 'http://localhost:5173',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'authorization,content-type,if-match',
    },
  });
  res
    .expectStatus(200)
    .expectHeader('access-control-allow-origin', 'http://localhost:5173')
    .expectHeaderContains('access-control-allow-headers', 'if-match')
    .expectHeaderContains('access-control-allow-methods', 'POST');
});

// The contract check on every response flags the plain-text body: that's F-05.
crossCase(
  'X-11b',
  'CORS, another origin: no Access-Control-Allow-Origin, an error envelope',
  { p3: true, knownIssue: 'F-05' },
  async ({ anon }) => {
    const res = await anon.request('OPTIONS', '/playlists', {
      headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' },
    });
    res.expectStatus(403).expectNoHeader('access-control-allow-origin');
  },
);

crossCase('X-12', 'the error envelope on every kind of error', async ({ anon, missing }) => {
  const errors = [
    await anon.api.account.me(),
    await anon.api.auth.login({}),
    await anon.api.catalog.artist(missing),
    await anon.api.playlists.read('abc'),
    await anon.api.auth.login(undefined, { raw: '{"username": ' }),
  ];
  assert.deepEqual(
    errors.map((r) => r.status),
    [401, 422, 404, 400, 400],
  );
  for (const res of errors) res.expectSchema('error');
});
