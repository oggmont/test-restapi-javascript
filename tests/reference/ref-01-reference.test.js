// T-REF-01 GET /reference/{name} · Auth: – · Covers: REF-01 to REF-03
import assert from 'node:assert/strict';
import { checkEach, pluck } from '#src/assertions.js';
import { endpoint, testCase } from '#src/runner/cases.js';

const REFERENCE_LISTS = [
  'countries',
  'artist-types',
  'album-types',
  'artist-roles',
  'credit-roles',
  'playlist-visibilities',
  'playlist-roles',
];

endpoint('T-REF-01', 'GET /reference/{name}', () => {
  testCase('H1', 'every list', async ({ anon }) => {
    await checkEach(REFERENCE_LISTS, async (name) => {
      const res = (await anon.api.catalog.reference(name)).expectStatus(200).expectSchema('reference-list');
      assert.ok(res.json.length > 0, `${name} is not empty`);
      res.expectHeader('cache-control', /max-age=\d+/);
    });
  });

  testCase('H2', 'known values', async ({ anon }) => {
    const codes = async (name) => pluck((await anon.api.catalog.reference(name)).json, 'code').sort();
    assert.deepEqual(await codes('playlist-visibilities'), ['private', 'public', 'unlisted']);
    assert.deepEqual(await codes('playlist-roles'), ['editor', 'viewer']);
  });

  testCase('N1', 'unknown list', async ({ anon, missing }) => {
    (await anon.api.catalog.reference(missing)).expectError(404, 'not_found');
  });

  testCase('I1', 'wrong case', async ({ anon }) => {
    (await anon.api.catalog.reference('COUNTRIES')).expectError(404);
  });
});
