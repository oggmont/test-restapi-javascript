# Architecture

How the suite is built, and why. For running it see [RUNNING.md](RUNNING.md); for adding cases see [WRITING-TESTS.md](WRITING-TESTS.md).

- [Goals](#goals)
- [Layers](#layers)
- [A run, start to end](#a-run-start-to-end)
- [The API object model](#the-api-object-model)
- [Responses and assertions](#responses-and-assertions)
- [Contract checks on every response](#contract-checks-on-every-response)
- [Test data and cleanup](#test-data-and-cleanup)
- [Cases, tags and known issues](#cases-tags-and-known-issues)
- [Parallelism and locks](#parallelism-and-locks)
- [Reporting](#reporting)
- [Dependencies](#dependencies)

## Goals

1. **The design is the source of truth.** Every test is a row of [API-Test-Design.md](https://github.com/oggmont/design-system-runlist/blob/main/API-Test-Design.md); its ID starts the test name. `make coverage` proves every row has a test.
2. **Native first.** The runner, HTTP client and assertions are Node.js built-ins: `node:test`, `fetch`, `node:assert`. The only runtime dependency is [Ajv](https://ajv.js.org) for JSON Schema.
3. **Dev only.** Three locks refuse any host but the local stack (see [Layers](#layers)).
4. **Nothing left behind.** What a test creates is deleted after it, even when the test fails, when the API wrongly accepts a request, or when a test process dies.

## Layers

```mermaid
flowchart TB
  T["tests/&lt;area&gt;/*.test.js<br/>one endpoint() per design endpoint, one testCase() per row"]
  R["src/runner<br/>cases.js (DSL, tags, known issues) · global-setup.js · inventory.js · tags.js"]
  F["src/fixtures<br/>RunData · TestUser · PlaylistRef · Catalog · Scope · Cleanup · Ledger · lock"]
  A["src/api<br/>Session → RunlistApi → AuthApi, PlaylistsApi, …"]
  H["src/http<br/>HttpClient (fetch) · ApiResponse (fluent assertions)"]
  C["src/contract<br/>invariants.js · schemas.js · schemas/*.json"]
  API[("Runlist API<br/>localhost:8081 (dev)")]
  T --> R --> F --> A --> H --> API
  T --> A
  H --> C
```

| Folder                    | Responsibility                                                                                                                                                                                                                                                         |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/config.js`           | Settings from the environment (and `.env`); `assertDev()`: lock 1, refuses non-local hosts.                                                                                                                                                                            |
| `src/http/`               | `HttpClient`: one `fetch` per request, a timeout, JSON bodies, `If-Match`, raw or empty bodies for negative cases. It refuses to be built for a non-local base URL (lock 2) and to send a request off that origin. `ApiResponse`: the exchange plus fluent assertions. |
| `src/contract/`           | The rules every response follows (§6, X-12) and the JSON Schemas (the same 44 files as the Python and Java suites).                                                                                                                                                    |
| `src/api/`                | The API object model: one class per area, one method per endpoint.                                                                                                                                                                                                     |
| `src/fixtures/`           | The test data of §4 and its cleanup.                                                                                                                                                                                                                                   |
| `src/runner/`             | How cases are declared, tagged and run; the global setup; the §8 inventory.                                                                                                                                                                                            |
| `src/reporters/allure.js` | A node:test reporter that writes Allure results and `reports/summary.json`.                                                                                                                                                                                            |
| `scripts/`                | `run-tests.js` (the single entry point), `summary.js` (gate), `coverage.js`, `dev-stack.sh` (lock 3), `pipeline.sh`.                                                                                                                                                   |

## A run, start to end

```mermaid
sequenceDiagram
  participant M as make / npm / CI
  participant RT as scripts/run-tests.js
  participant N as node --test (runner process)
  participant GS as global-setup.js
  participant W as test processes (WORKERS)
  participant A as API (dev)
  M->>RT: TAGS, CASE, ADMIN, KNOWN_ISSUES
  RT->>N: --test-global-setup, --test-concurrency, --experimental-test-tag-filter, reporters
  N->>GS: globalSetup()
  GS->>GS: assertDev(BASE_URL)
  GS->>A: sign up 4 users, resolve the catalog, 3 playlists, follows, collaborators
  GS->>N: RUNLIST_RUN_DATA (JSON), RUNLIST_LEDGER
  N->>W: one process per test file, environment inherited
  W->>A: cases (each in its own Scope, cleaned up after it)
  W-->>N: events (pass, fail, todo, tags)
  N->>GS: globalTeardown()
  GS->>A: DELETE /me for the run's users, and every account still open in the ledger
```

`scripts/run-tests.js` turns the environment into node:test flags: `TAGS` becomes `--experimental-test-tag-filter` (with `not admin` added unless `ADMIN=1`), `CASE` becomes `--test-name-pattern`, and `RERUN=1` turns the failed and broken names of the last `reports/summary.json` into an exact name pattern over their files (node's own `--test-rerun-failures` keys tests by source location, and every case is declared in `cases.js`). With `CASE`, only the files that declare that ID are started. Every Make target, npm script, the local pipeline and the workflow go through it, so a selection means the same thing everywhere.

The global setup runs **once per run**, not once per process. Test processes rebuild the run data from `RUNLIST_RUN_DATA` (`src/runner/run-context.js`). Before each case the wrapper logs fixture users in again if their token is older than 12 minutes (§3 rule 8).

## The API object model

```js
const anon = Session.anonymous(); // no Authorization header
await anon.api.playlists.read(id);
await owner.api.tracks.add(id, { track_ids: [t4] }, { ifMatch: etag }); // owner is a TestUser (a Session)
await owner.request('GET', '/playlists/abc'); // anything the model doesn't cover
```

- `Session` holds the caller (anon, a `TestUser`, or a fixed token in `TokenSession` for bad, tampered or deleted tokens) and adds its token to every request.
- `session.api` is a `RunlistApi`: `auth`, `account`, `users`, `playlists`, `tracks`, `collaborators`, `library`, `follows`, `catalog`, `admin`. Each method documents its design ID (`/** T-PL-01 POST /playlists */`).
- Methods **never assert**: they return the `ApiResponse`. The same method serves the happy path and every negative case. Options (last argument) shape negative requests: `raw` (malformed JSON), `noBody`, `contentType`, `ifMatch`, `headers`, `token` (overrides the caller's), `contract: false`.

## Responses and assertions

`ApiResponse` keeps the request (Authorization and passwords redacted in output) and the response, and offers chainable checks that follow §3 rule 5 (status, then error code, then shape):

```js
res
  .expectStatus(201)
  .expectSchema('playlist-detail')
  .expectEtag()
  .expectLocation(/\/playlists\/\d+$/);
res.expectError(422, 'unknown_track'); // status, envelope, error.code
res.expectInvalid(['username', 'password']); // 422 validation_failed naming the fields
res.expectPaged(100, 0);
res.expectEmptyPage();
res.expectNewEtag(previous);
```

Every failure message ends with the exchange (`--- exchange ---`: method, URL, body sent, status, time, body received), so a report explains itself. `error.message` is never asserted.

`src/assertions.js` adds checks on data: `assertSorted` (accent- and case-insensitive, nulls last), `assertTrackOrder` (order and positions 1..n), `assertIncludes`/`assertExcludes`, `assertDistinct`, `assertJwt`/`decodeJwt`, and `checkEach` for **soft assertions** over data-driven rows (every failing row is listed, not only the first).

## Contract checks on every response

`HttpClient` runs `checkContract()` on every response the suite receives, from tests and fixtures alike (§6, X-12):

- a body is `application/json`; a `204` has none; every `4xx`/`5xx` body matches the error envelope;
- no `password`, `password_hash` or `auth_subject` anywhere;
- `*_at` timestamps are ISO 8601 UTC (GEN-05), `duration` is `[h:]m:ss` (GEN-07);
- an `ETag` is a strong, quoted integer.

A violation throws `ContractViolation` and fails the test that sent the request. F-05 was found this way.

## Test data and cleanup

| Object        | Scope    | What it is                                                                                                                                                                |
| ------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RunData`     | the run  | `owner`, `editor`, `viewer`, `stranger` (§4.2), `plPrivate`, `plPublic`, `plShared` (§4.3), `catalog` (§4.4). Read-only for tests.                                        |
| `TestUser`    | –        | A logged-in user and a `Session`; `String(user)` is the username; `fresh()` logs in again when the token gets old; `delete()` tries the token, then every known password. |
| `PlaylistRef` | –        | `id`, `owner`, `shareToken`; `etag()` reads the current version (never computed, PL-26).                                                                                  |
| `Catalog`     | the run  | IDs resolved by slug at the start of the run: `t1`…`t5`, `albumId`, `songId`, `personId`, `genreId`, `tMany` (21 tracks).                                                 |
| `Scope`       | one case | `user()` (`fresh`), `account()` (sign-up credentials), `playlist()`, `sharedPlaylist()` (`pl_fresh`), `favorite()`, `atFavoriteLimit()`, `userWithPlaylists(20)`…         |

**Cleanup doesn't depend on tests remembering it.** Each case runs inside its `Scope` through `AsyncLocalStorage`, and the scope observes every response the case receives:

- `POST /users` → `201`: the account is deleted after the case. `Scope.user()` and `Scope.account()` register the username **before** the sign-up is sent, because a sign-up that times out on our side may still succeed on the server;
- `POST /playlists` and `POST /playlists/{id}/copy` → `201`: the playlist is deleted, as its creator, even in a negative case where the API should have refused it;
- `PUT /me/password`, `PUT /admin/users/{u}/password` → `204`: cleanup learns the new password.

Cleanup runs newest first (a playlist before its owner), is best effort (a failure is a warning, never a test failure), and runs whether the case passed or not.

**The ledger** (`reports/.ledger/<run>.jsonl`) records every account before it's created and crosses it out once deleted. A test process can crash or be killed; the global teardown deletes whatever is still open. A run that leaves nothing open removes its ledger. For runs killed outright, `make sweep` deletes `t<6 hex>.*` users from the dev database.

Catalog rows created by the opt-in `admin` cases can't be deleted through the API (§3 rule 7): their names contain the run ID, and `make stack-reset` removes them.

## Cases, tags and known issues

```js
endpoint('T-PL-01', 'POST /playlists', () => {
  testCase('H1', 'create with tracks', async ({ owner, catalog, run }) => { … });
  testCase('L2', '21st owned playlist', async ({ scope }) => { … });
  testCase('I4', 'mismatch', { knownIssue: 'F-09' }, async (ctx) => { … });
});
crossCase('X-03', 'unknown endpoint', { knownIssue: 'F-04' }, async ({ anon }) => { … });
```

- `endpoint()` is a `describe` named `T-PL-01 POST /playlists`; `testCase()` is a `test` named `T-PL-01-H1 create with tracks`.
- **Tags** come from the ID (`src/runner/tags.js`): area (`playlists`), category (`happy`), priority (`p1` for H1, `p3` for L and `{ p3: true }`, otherwise `p2`), plus `serial`, `known-issue` and the finding (`F-09`). They are native node:test tags, selected with `--experimental-test-tag-filter` (`TAGS='playlists and not limit'`).
- The case function gets a context: `{ t, data, scope, anon, owner, editor, viewer, stranger, plPrivate, plPublic, plShared, catalog, run, pw, missing, admin() }`.
- **Known issues** are strict expected failures: on failure the wrapper calls `t.todo('F-09: …')` and rethrows, so node:test reports a TODO that doesn't fail the run. On success it throws `XPASS(strict)`, so the mark can't outlive the bug. `KNOWN_ISSUES=fail` turns them into ordinary tests.
- `admin` cases skip with a reason when the admin credentials aren't set.

## Parallelism and locks

node:test runs each test file in its own process, `WORKERS` (default 4) at a time; cases inside a file run in order. bcrypt in the API (sign-up, login) is the ceiling, as in the sibling suites.

Cases that compare a shared counter before and after (§3 rule 9) take a cross-process lock (`src/fixtures/lock.js`, an atomic `mkdir`), and so do the cases that change that counter:

| Lock              | Held by                                               | Protects                                             |
| ----------------- | ----------------------------------------------------- | ---------------------------------------------------- |
| `artists`         | cases that follow artists (T-FOL-03, -04, -07)        | T-FOL-03-H2 (`serial`): an artist's `follower_count` |
| `owner-followers` | cases that follow the owner (T-ACC-04, T-FOL-05, -06) | T-ACC-04-H2 (`serial`): the owner's `follower_count` |
| `owner-favorites` | cases where the owner favorites a `pl_fresh`          | the owner's 5-favorite limit (G-01)                  |

The lock is held through the case's cleanup too, so the counters are back before the next holder reads them.

## Reporting

`scripts/run-tests.js` attaches three reporters to one run:

| Reporter                              | Output                                                  | For                                      |
| ------------------------------------- | ------------------------------------------------------- | ---------------------------------------- |
| `spec` (built-in)                     | the terminal                                            | people                                   |
| `junit` (built-in)                    | `reports/junit.xml`                                     | CI tools                                 |
| `src/reporters/allure.js` (this repo) | `reports/allure-results/*.json`, `reports/summary.json` | the Allure 3 report and the quality gate |

The Allure reporter is an async generator over node:test events, so no adapter is needed. It labels each result with epic (area), feature (endpoint), story (category), severity (priority) and every tag; maps assertion and contract failures to `failed`, other errors to `broken`, and known issues to `skipped` with a link to their finding. `allurerc.mjs` groups known issues into their own category. `scripts/summary.js` prints the Markdown summary (also to the GitHub run page) and is the gate: it exits 1 on any failed or broken test, or when nothing ran.

## Dependencies

| Package                           | Kind                     | Why                                                        |
| --------------------------------- | ------------------------ | ---------------------------------------------------------- |
| `ajv`                             | runtime                  | JSON Schema draft 2020-12 (Node has no built-in validator) |
| `eslint`, `@eslint/js`, `globals` | dev                      | lint                                                       |
| `prettier`                        | dev                      | formatting                                                 |
| `allure@3`                        | via `npx`, not installed | the HTML report                                            |

Everything else (test runner, tags, global setup, name patterns, reporters, HTTP, assertions, `.env` loading, `AsyncLocalStorage`, `fs.globSync`) is Node.js 26 itself.
