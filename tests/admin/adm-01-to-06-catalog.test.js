// T-ADM-01 … T-ADM-06: catalog administration · Auth: curator and above (the tests use the admin)
// Covers: ADM-01 to ADM-14 · Tag `admin`: opt-in (ADMIN=1, make full / make admin). Needs the admin
// credentials, and leaves catalog rows named with the run ID until `make stack-reset` (§9.12): the
// API can't delete catalog rows.
//
// Each case creates the artist or album it changes (no order between tests): adminArtist() and
// adminAlbum() stand for "the artist from T-ADM-01" and "the album from T-ADM-03".
import assert from 'node:assert/strict';
import { assertExcludes, assertIncludes, checkEach, pluck } from '#src/assertions.js';
import { MISSING_ID } from '#src/fixtures/constants.js';
import { endpoint, testCase } from '#src/runner/cases.js';

let n = 0;

/** A new artist `Test Artist {run} <pid>-<n>`, created by the admin. */
async function adminArtist({ admin, run }) {
  const name = `Test Artist ${run} ${process.pid}-${++n}`;
  const body = { name, artist_type: 'group', country_code: 'MX' };
  const created = (await (await admin()).api.admin.createArtist(body)).expectStatus(201).json;
  return { id: created.artist_id, name, slug: created.slug };
}

/** The body of a valid album of `artistId`, with `changes`. */
const albumBody = (artistId, ctx, changes = {}) => ({
  title: `Test Album ${ctx.run} ${process.pid}-${++n}`,
  artist_id: artistId,
  album_type: 'studio',
  release_date: '2003-11-17',
  artists: [{ artist_id: artistId, role: 'main' }],
  genres: [{ genre_id: ctx.catalog.genreId, is_primary: true }],
  ...changes,
});

/** A new studio album of a new artist, Rock as its primary genre. */
async function adminAlbum(ctx) {
  const artist = await adminArtist(ctx);
  const created = (await (await ctx.admin()).api.admin.createAlbum(albumBody(artist.id, ctx))).expectStatus(201).json;
  return { id: created.album_id, artist };
}

/** A fresh user promoted to curator by the admin. */
async function curator({ scope, admin }) {
  const fresh = await scope.user();
  (await (await admin()).api.admin.setRole(fresh.username, { role: 'curator' })).expectStatus(200);
  return fresh;
}

endpoint('T-ADM-01', 'POST /admin/artists', () => {
  testCase('H1', 'create an artist, slug generated', async ({ admin, anon, run }) => {
    const res = (
      await (
        await admin()
      ).api.admin.createArtist({ name: `Test Artist ${run}`, artist_type: 'group', country_code: 'MX' })
    )
      .expectStatus(201)
      .expectLocation(`/api/v1/artists/test-artist-${run}`);
    assert.equal(res.json.slug, `test-artist-${run}`);
    assert.equal(
      (await anon.api.catalog.artist(`test-artist-${run}`)).expectStatus(200).json.name,
      `Test Artist ${run}`,
    );
  });

  testCase('H2', 'a curator can write the catalog', { p3: true }, async (ctx) => {
    const user = await curator(ctx);
    (await user.api.admin.createArtist({ name: `Curator Artist ${ctx.run}`, artist_type: 'solo' })).expectStatus(201);
  });

  testCase('C1', 'slug taken', async ({ admin, run, catalog }) => {
    const body = { name: `Copycat ${run}`, artist_type: 'group', slug: catalog.band };
    (await (await admin()).api.admin.createArtist(body)).expectError(409, 'slug_taken');
  });

  testCase('I1', 'unknown type or country', async ({ admin, run }) => {
    const api = (await admin()).api.admin;
    await checkEach(
      [
        { name: `Bogus ${run}`, artist_type: 'bogus' },
        { name: `Nowhere ${run}`, artist_type: 'group', country_code: 'ZZ' },
      ],
      async (body) => (await api.createArtist(body)).expectError(422),
    );
  });

  testCase('I2', 'disbanded before formed', async ({ admin, run }) => {
    const body = { name: `Backwards ${run}`, artist_type: 'group', formed_year: 2000, disbanded_year: 1990 };
    (await (await admin()).api.admin.createArtist(body)).expectError(422);
  });

  testCase('I3', 'bad slug, bad URL', async ({ admin, run }) => {
    const api = (await admin()).api.admin;
    await checkEach(
      [
        ['slug', 'Not A Slug'],
        ['image_url', 'ftp://x'],
      ],
      async ([field, value]) =>
        (await api.createArtist({ name: `Field ${run}`, artist_type: 'group', [field]: value })).expectError(
          422,
          undefined,
          {
            fields: [field],
          },
        ),
    );
  });

  testCase('E1', 'empty object, blank name', async ({ admin }) => {
    const api = (await admin()).api.admin;
    await checkEach([{}, { name: '', artist_type: 'group' }], async (body) =>
      (await api.createArtist(body)).expectError(422, undefined, { fields: ['name'] }),
    );
  });

  testCase('E2', 'no body', async ({ admin }) => {
    (await (await admin()).api.admin.createArtist(undefined, { noBody: true })).expectError(400, 'bad_request');
  });

  testCase('F1', 'listener', async ({ stranger, run }) => {
    (await stranger.api.admin.createArtist({ name: `Listener ${run}`, artist_type: 'group' })).expectError(
      403,
      'forbidden',
    );
  });

  testCase('U1', 'no token', async ({ anon }) => {
    (await anon.api.admin.createArtist({ name: 'x', artist_type: 'group' })).expectError(401, 'unauthorized');
  });
});

endpoint('T-ADM-02', 'PATCH /admin/artists/{id}', () => {
  testCase('H1', 'rename keeps the slug', async (ctx) => {
    const artist = await adminArtist(ctx);
    const name = `Renamed ${ctx.run} ${artist.id}`;
    const body = (await (await ctx.admin()).api.admin.updateArtist(artist.id, { name })).expectStatus(200).json;
    assert.equal(body.name, name);
    assert.equal(body.slug, artist.slug);
  });

  testCase('H2', 'slug null regenerates it from the name', async (ctx) => {
    const artist = await adminArtist(ctx);
    const api = (await ctx.admin()).api.admin;
    (await api.updateArtist(artist.id, { name: `Renamed ${ctx.run} ${artist.id}` })).expectStatus(200);
    assert.equal(
      (await api.updateArtist(artist.id, { slug: null })).expectStatus(200).json.slug,
      `renamed-${ctx.run}-${artist.id}`,
    );
  });

  testCase('N1', 'unknown artist', async ({ admin }) => {
    (await (await admin()).api.admin.updateArtist(MISSING_ID, { name: 'x' })).expectError(404);
  });

  testCase('I1', 'blank name, bad slug', async (ctx) => {
    const artist = await adminArtist(ctx);
    const api = (await ctx.admin()).api.admin;
    await checkEach([{ name: '' }, { slug: 'Bad Slug' }], async (body) =>
      (await api.updateArtist(artist.id, body)).expectError(422),
    );
  });

  testCase('I2', 'wrong type', async ({ admin }) => {
    (await (await admin()).api.admin.updateArtist('abc', { name: 'x' })).expectError(400, 'bad_request');
  });

  testCase('E1', 'no body', async (ctx) => {
    const artist = await adminArtist(ctx);
    (await (await ctx.admin()).api.admin.updateArtist(artist.id, undefined, { noBody: true })).expectError(
      400,
      'bad_request',
    );
  });

  testCase('F1', 'listener', async (ctx) => {
    const artist = await adminArtist(ctx);
    (await ctx.stranger.api.admin.updateArtist(artist.id, { name: 'x' })).expectError(403, 'forbidden');
  });

  testCase('U1', 'no token', async ({ anon }) => {
    (await anon.api.admin.updateArtist(1, { name: 'x' })).expectError(401, 'unauthorized');
  });
});

endpoint('T-ADM-03', 'POST /admin/albums', () => {
  testCase('H1', 'an album with its artists and genres', async (ctx) => {
    const artist = await adminArtist(ctx);
    const res = (await (await ctx.admin()).api.admin.createAlbum(albumBody(artist.id, ctx)))
      .expectStatus(201)
      .expectLocation(/\/api\/v1\/albums\/\d+$/);
    const album = (await ctx.anon.api.catalog.album(res.json.album_id)).expectStatus(200).json;
    assertIncludes(pluck(album.artists, 'artist_id'), artist.id, 'artists');
    assertIncludes(album.genres, 'Rock', 'genres');
  });

  // Every negative body is otherwise valid, with exactly one thing wrong (docs/FINDINGS.md, F-09).
  testCase('I1', 'two primary genres', { knownIssue: 'F-10' }, async (ctx) => {
    const artist = await adminArtist(ctx);
    const genres = [
      { genre_id: ctx.catalog.genreId, is_primary: true },
      { genre_id: ctx.catalog.otherGenreId, is_primary: true },
    ];
    (await (await ctx.admin()).api.admin.createAlbum(albumBody(artist.id, ctx, { genres }))).expectError(
      422,
      'multiple_primary_genres',
    );
  });

  testCase('I2', 'no primary genre (checked at commit)', async (ctx) => {
    const artist = await adminArtist(ctx);
    const genres = [{ genre_id: ctx.catalog.genreId, is_primary: false }];
    (await (await ctx.admin()).api.admin.createAlbum(albumBody(artist.id, ctx, { genres }))).expectError(422);
  });

  testCase('I3', 'unknown artist', async (ctx) => {
    const body = albumBody(MISSING_ID, ctx);
    (await (await ctx.admin()).api.admin.createAlbum(body)).expectError(422);
  });

  testCase('I4', "release_year doesn't match release_date", { knownIssue: 'F-09' }, async (ctx) => {
    const artist = await adminArtist(ctx);
    (await (await ctx.admin()).api.admin.createAlbum(albumBody(artist.id, ctx, { release_year: 1999 }))).expectError(
      422,
    );
  });

  testCase('E1', 'empty artists', async (ctx) => {
    const artist = await adminArtist(ctx);
    (await (await ctx.admin()).api.admin.createAlbum(albumBody(artist.id, ctx, { artists: [] }))).expectError(
      422,
      undefined,
      {
        fields: ['artists'],
      },
    );
  });

  testCase('E2', 'empty object', async ({ admin }) => {
    (await (await admin()).api.admin.createAlbum({})).expectError(422, undefined, { fields: ['title', 'artist_id'] });
  });

  testCase('F1', 'listener', async ({ stranger }) => {
    (await stranger.api.admin.createAlbum({ title: 'x', artist_id: 1 })).expectError(403, 'forbidden');
  });

  testCase('U1', 'no token', async ({ anon }) => {
    (await anon.api.admin.createAlbum({ title: 'x', artist_id: 1 })).expectError(401, 'unauthorized');
  });
});

endpoint('T-ADM-04', 'POST /admin/albums/{id}/tracks', () => {
  const track = (name, number, extra = {}) => ({ name, track_number: number, milliseconds: 180000, ...extra });

  testCase('H1', 'add tracks', async (ctx) => {
    const album = await adminAlbum(ctx);
    const name = `Track ${ctx.run}`;
    const body = (
      await (await ctx.admin()).api.admin.addAlbumTracks(album.id, { tracks: [track(name, 1)] })
    ).expectStatus(201).json;
    assertIncludes(pluck(body.items, 'name'), name, 'the answer');
    assertIncludes(
      pluck((await ctx.anon.api.catalog.albumTracks(album.id)).json.items, 'name'),
      name,
      "the album's tracks",
    );
  });

  testCase('C1', 'track number taken', async (ctx) => {
    const album = await adminAlbum(ctx);
    const api = (await ctx.admin()).api.admin;
    (await api.addAlbumTracks(album.id, { tracks: [track(`First ${ctx.run}`, 1, { disc_number: 1 })] })).expectStatus(
      201,
    );
    (await api.addAlbumTracks(album.id, { tracks: [track(`Again ${ctx.run}`, 1, { disc_number: 1 })] })).expectStatus(
      409,
      422,
    );
  });

  testCase('I1', 'bad values', async (ctx) => {
    const album = await adminAlbum(ctx);
    const api = (await ctx.admin()).api.admin;
    await checkEach(
      [track(`Zero ${ctx.run}`, 2, { milliseconds: 0 }), track(`ISRC ${ctx.run}`, 3, { isrc: 'bad' })],
      async (t) =>
        (await api.addAlbumTracks(album.id, { tracks: [t] })).expectError(422, undefined, { fields: ['tracks'] }),
    );
  });

  testCase('N1', 'unknown album', async ({ admin }) => {
    (await (await admin()).api.admin.addAlbumTracks(MISSING_ID, { tracks: [track('x', 1)] })).expectError(404);
  });

  testCase('E1', 'empty list', async (ctx) => {
    const album = await adminAlbum(ctx);
    (await (await ctx.admin()).api.admin.addAlbumTracks(album.id, { tracks: [] })).expectError(422);
  });

  testCase('E2', 'no body', async (ctx) => {
    const album = await adminAlbum(ctx);
    (await (await ctx.admin()).api.admin.addAlbumTracks(album.id, undefined, { noBody: true })).expectError(
      400,
      'bad_request',
    );
  });

  testCase('F1', 'listener', async ({ stranger, catalog }) => {
    (await stranger.api.admin.addAlbumTracks(catalog.albumId, { tracks: [track('x', 99)] })).expectError(
      403,
      'forbidden',
    );
  });

  testCase('U1', 'no token', async ({ anon }) => {
    (await anon.api.admin.addAlbumTracks(1, { tracks: [track('x', 99)] })).expectError(401, 'unauthorized');
  });
});

endpoint('T-ADM-05', 'PUT /admin/albums/{id}/genres', () => {
  testCase('H1', 'replace the genres', async (ctx) => {
    const album = await adminAlbum(ctx);
    const genres = [{ genre_id: ctx.catalog.otherGenreId, is_primary: true }];
    (await (await ctx.admin()).api.admin.setAlbumGenres(album.id, { genres })).expectStatus(200);
    const read = (await ctx.anon.api.catalog.album(album.id)).json;
    assert.equal(read.genres.length, 1, 'one genre');
    assertExcludes(read.genres, 'Rock', 'genres');
  });

  testCase('I1', 'not exactly one primary', async (ctx) => {
    const album = await adminAlbum(ctx);
    const api = (await ctx.admin()).api.admin;
    const { genreId, otherGenreId } = ctx.catalog;
    await checkEach(
      [
        [{ genre_id: genreId, is_primary: false }],
        [
          { genre_id: genreId, is_primary: true },
          { genre_id: otherGenreId, is_primary: true },
        ],
      ],
      async (genres) => (await api.setAlbumGenres(album.id, { genres })).expectError(422),
    );
  });

  testCase('I2', 'unknown genre', async (ctx) => {
    const album = await adminAlbum(ctx);
    (
      await (
        await ctx.admin()
      ).api.admin.setAlbumGenres(album.id, { genres: [{ genre_id: MISSING_ID, is_primary: true }] })
    ).expectError(422);
  });

  testCase('N1', 'unknown album', async ({ admin, catalog }) => {
    const genres = [{ genre_id: catalog.genreId, is_primary: true }];
    (await (await admin()).api.admin.setAlbumGenres(MISSING_ID, { genres })).expectError(404);
  });

  testCase('E1', 'empty object', async (ctx) => {
    const album = await adminAlbum(ctx);
    (await (await ctx.admin()).api.admin.setAlbumGenres(album.id, {})).expectError(422, undefined, {
      fields: ['genres'],
    });
  });

  testCase('F1', 'listener', async ({ stranger, catalog }) => {
    const genres = [{ genre_id: catalog.genreId, is_primary: true }];
    (await stranger.api.admin.setAlbumGenres(catalog.albumId, { genres })).expectError(403, 'forbidden');
  });

  testCase('U1', 'no token', async ({ anon }) => {
    (await anon.api.admin.setAlbumGenres(1, { genres: [{ genre_id: 1, is_primary: true }] })).expectError(
      401,
      'unauthorized',
    );
  });
});

// Q-T-07: a track added without song_id gets no song, so the tests own no song. The happy path and
// the duplicate would change seed data, so they're skipped; the refusals change nothing and run on a
// seed song.
const Q_T_07 = 'Q-T-07: a new track gets no song, so there is no song the tests own (the case would change seed data)';

endpoint('T-ADM-06', 'POST /admin/songs/{id}/credits', () => {
  testCase('H1', 'add a credit', { skip: Q_T_07 }, async () => {});
  testCase('C1', 'duplicate credit', { skip: Q_T_07 }, async () => {});

  testCase('I1', 'unknown person or role', async ({ admin, catalog }) => {
    const api = (await admin()).api.admin;
    await checkEach(
      [
        { person_id: MISSING_ID, role: 'writer' },
        { person_id: catalog.personId, role: 'bogus' },
      ],
      async (credit) => (await api.addCredits(catalog.songId, { credits: [credit] })).expectError(422),
    );
  });

  testCase('N1', 'unknown song', async ({ admin, catalog }) => {
    (
      await (
        await admin()
      ).api.admin.addCredits(MISSING_ID, { credits: [{ person_id: catalog.personId, role: 'writer' }] })
    ).expectError(404);
  });

  testCase('E1', 'empty list', async ({ admin, catalog }) => {
    (await (await admin()).api.admin.addCredits(catalog.songId, { credits: [] })).expectError(422);
  });

  testCase('F1', 'listener', async ({ stranger, catalog }) => {
    (
      await stranger.api.admin.addCredits(catalog.songId, {
        credits: [{ person_id: catalog.personId, role: 'writer' }],
      })
    ).expectError(403, 'forbidden');
  });

  testCase('U1', 'no token', async ({ anon }) => {
    (await anon.api.admin.addCredits(1, { credits: [{ person_id: 1, role: 'writer' }] })).expectError(
      401,
      'unauthorized',
    );
  });
});
