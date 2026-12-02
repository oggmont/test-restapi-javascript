# Writing tests

How to add or change a case. The rules come from API-Test-Design.md §3; [ARCHITECTURE.md](ARCHITECTURE.md) explains the pieces.

## 1. Start from the design

Every test is a row of [API-Test-Design.md](https://github.com/oggmont/design-system-runlist/blob/main/API-Test-Design.md). Find the endpoint's section (`#### T-PLT-03 POST /playlists/{id}/tracks`) and the row (`L2 | Partly fits: nothing is added | Playlist with 18, add 3 | 422 playlist_full; still 18 entries`).

- The test file is `tests/<area>/<id>-<slug>.test.js`. Small related endpoints may share a file (`usr-01-to-05-users.test.js`).
- IDs are stable: add new ones, never renumber. A variant that splits a row gets a letter (`H1b`). An unnumbered design row (`E`) becomes `E1` with the row named in the title.
- After adding or removing cases, run `make coverage` and commit the regenerated `docs/COVERAGE.md`: 0 missing.

## 2. Declare the case

```js
// T-PLT-03 POST /playlists/{id}/tracks (add) · Auth: owner, editor · Covers: PLT-02, PLT-05 to PLT-08
import assert from 'node:assert/strict';
import { endpoint, testCase } from '#src/runner/cases.js';

endpoint('T-PLT-03', 'POST /playlists/{id}/tracks', () => {
  testCase('L2', 'partly fits: nothing is added', async ({ scope, owner, catalog }) => {
    const playlist = await scope.sharedPlaylist({ tracks: catalog.tMany.slice(0, 18) });
    const ifMatch = await playlist.etag();
    (await owner.api.tracks.add(playlist.id, { track_ids: catalog.tMany.slice(18, 21) }, { ifMatch })).expectError(
      422,
      'playlist_full',
    );
    assert.equal((await playlist.trackIds()).length, 18, 'still 18 entries');
  });
});
```

The ID gives the tags (area, category, priority). Pass options only for what the ID can't say:

| Option                           | When                                                                                               |
| -------------------------------- | -------------------------------------------------------------------------------------------------- |
| `{ p3: true }`                   | The design marks the row **(P3)** (L rows are p3 already).                                         |
| `{ serial: true, lock: 'name' }` | The case compares a shared counter before and after.                                               |
| `{ lock: 'name' }`               | The case changes a counter or limit another case compares (see the locks in ARCHITECTURE.md).      |
| `{ knownIssue: 'F-nn' }`         | The API differs from the design; see [section 6](#6-when-the-api-differs-from-the-design).         |
| `{ skip: 'reason' }`             | The case can't be reached (an open question, Q-T-06). The reason shows in reports and COVERAGE.md. |
| `{ timeout: ms }`                | Longer than the default (60 s, p3: 180 s).                                                         |

Cross-cutting cases use `crossCase('X-07', 'title', options, fn)`; data-driven ones call it once per row so each row is its own result (`tests/cross/x-data-driven.test.js`).

## 3. Use the fixtures, create what you change

The context has the run's read-only data: `owner`, `editor`, `viewer`, `stranger` (logged-in `TestUser`s), `plPrivate`, `plPublic`, `plShared`, `catalog` (`t1`…`t5`, `t123`, `tMany`, `albumId`, `songId`, `personId`, `genreId`, slugs), `run`, `pw`, `missing`, and `anon`.

**Never change run data** (§3 rule 2). A case that writes uses its `scope`:

| Need                                                     | Call                                           |
| -------------------------------------------------------- | ---------------------------------------------- |
| A user for exact counts, empty lists, limits             | `await scope.user()`                           |
| Credentials for a sign-up the case sends                 | `scope.account()`                              |
| `pl_fresh`: the owner's, editor + viewer, `{t1}{t2}{t3}` | `await scope.sharedPlaylist({ tracks })`       |
| A private playlist of anyone                             | `await scope.playlist(user, { tracks, name })` |
| Make a playlist public                                   | `await scope.favorite(user, playlist)`         |
| 5 favorites and a spare                                  | `await scope.atFavoriteLimit()`                |
| A user at the 20-playlist limit                          | `await scope.userWithPlaylists(20)`            |

Everything the case creates is deleted after it, newest first: the scope also deletes accounts and playlists the case created through the endpoint under test. Admin rows are the exception (they stay until `make stack-reset`).

## 4. Send exactly one wrong thing

A negative request is otherwise valid, with exactly one thing wrong. If a track-list write isn't about `If-Match`, send a current one (`await playlist.etag()`). If an admin body isn't about `artists`, include valid `artists`. Otherwise a 422 for another reason makes the case pass, or hides a fix behind a known issue.

| Negative                                   | How                                                                                 |
| ------------------------------------------ | ----------------------------------------------------------------------------------- |
| U1 no token                                | `anon.api…`                                                                         |
| U2 / U3 bad or tampered token              | `{ token: BAD_TOKEN }`, `{ token: tamper(owner.token) }` (data-driven in X-01/X-02) |
| I1 malformed JSON                          | `{ raw: '{"name": ' }`                                                              |
| E1 no body                                 | `{ noBody: true }` (Content-Type set, no body)                                      |
| P1 stale / P2 missing / P3 weak `If-Match` | `{ ifMatch: STALE_ETAG }` · omit it · `await playlist.weakEtag()`                   |
| N1 unknown                                 | `MISSING_ID`, `missing`                                                             |
| Wrong type in the path                     | pass `'abc'` as the ID                                                              |

## 5. Assert status, then code, then shape

```js
res.expectStatus(200).expectSchema('playlist-tracks-page').expectPaged();
res.expectError(404, 'not_found');
res.expectError(422, undefined, { fields: ['track_ids'] }); // track_ids also matches track_ids[0]
res.expectInvalid(['username', 'password']); // 422 validation_failed
```

- Never assert `error.message`; it's for people.
- **No absolute counts on shared data** (§3 rule 3). Assert relations: the item is listed, the order holds, `total` ≥ items, before/after deltas on the case's own data.
- **Versions are opaque**: read `ETag`, send it back, compare (`expectNewEtag(previous)`); never compute the next one.
- Resolve catalog IDs through `catalog`; never hard-code an ID.
- Data-driven rows inside one case: `checkEach(rows, async (row) => …)` reports every failing row.
- Don't repeat the contract checks (content type, envelope, secrets, timestamps, ETag format): the client runs them on every response.
- No order between cases: if the design says "after H2", repeat H2's steps.

## 6. When the API differs from the design

Keep asserting the **design**. Then:

1. Add `{ knownIssue: 'F-nn' }` (a new number, or an existing finding).
2. Describe it in [FINDINGS.md](FINDINGS.md): the request, the answer, which document says otherwise, a severity.
3. Check it fails **for the documented reason**: `KNOWN_ISSUES=fail make one CASE=<id>`, and read the message.

Don't change a test to match the API unless the design changed. Design changes go to design-system-runlist, API changes to restapi-spring-runlist.

## 7. Before you hand it over

```bash
make lint                 # ESLint, Prettier, actionlint
make framework            # self-tests
make one CASE=T-PLT-03    # the endpoint you touched
make test                 # everything (or make pipeline)
make coverage             # 0 missing; commit docs/COVERAGE.md
```
