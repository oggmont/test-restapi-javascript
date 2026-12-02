# test-restapi-javascript

Automated tests of the **Runlist REST API** ([restapi-spring-runlist](https://github.com/oggmont/restapi-spring-runlist)) built only on Node.js built-ins: **`node:test`** as the runner, **`fetch`** as the HTTP client and **`node:assert`** for assertions. The single runtime dependency is [Ajv](https://ajv.js.org) for **JSON Schema** validation.

The cases are the ones of [API-Test-Design.md](https://github.com/oggmont/design-system-runlist/blob/main/API-Test-Design.md): every endpoint's happy path and its unauthenticated, invalid, empty, not-found, forbidden, precondition, conflict and limit cases, plus the cross-cutting tests. **All 536 design cases are traced** ([docs/COVERAGE.md](docs/COVERAGE.md)): 533 automated and 3 skipped on purpose, because the current seed can't reach them (Q-T-06, Q-T-07). The data-driven cross-cutting cases expand to **747 tests** in all.

The sibling suites test the same design: [test-restapi-python](https://github.com/oggmont/test-restapi-python) (pytest + Tavern), [test-restapi-java](https://github.com/oggmont/test-restapi-java) (JUnit + REST Assured), [test-restapi-robot](https://github.com/oggmont/test-restapi-robot) (Robot Framework) and [test-restapi-postman](https://github.com/oggmont/test-restapi-postman) (a happy-path Postman collection). The first three share the JSON Schemas and the finding IDs.

> **Dev only.** The suite refuses to start unless `BASE_URL` points at the local Docker stack (`localhost`). prod (GCP) is never touched; the GitHub workflow builds a throwaway stack inside its runner.

## Quick start

```bash
nvm install            # Node 26 (.nvmrc)
make install           # npm ci
make env               # .env with the admin credentials of ../restapi-spring-runlist/.env
make stack-up          # PostgreSQL + API in Docker (sibling repos), or reuse the running stack
make test              # everything but the opt-in admin tests (~1 min)
make serve             # Allure 3 report
```

```bash
make smoke                       # p1: every endpoint's H1
make area AREA=playlists         # one area
make one CASE=T-PLT-03-L2        # one case (or CASE=T-PLT-03 for the endpoint)
TAGS='tracks and not limit' make test
make full                        # admin too (leaves catalog rows until make stack-reset)
make rerun                       # only what failed last time
make pipeline                    # the CI pipeline, locally
make help                        # everything
```

## The pipeline

[.github/workflows/api-tests.yml](.github/workflows/api-tests.yml) runs **on demand** (Actions → API tests → Run workflow, or `gh workflow run api-tests.yml -f tags=p1`). It builds and starts a throwaway dev stack (database + API) inside the runner, then runs lint, the framework self-tests and the API tests. It publishes the Allure report as an artifact and the summary on the run page, and fails on any failed test. Run the same steps locally with `make pipeline`, or the workflow file itself with `make act`. See [docs/RUNNING.md](docs/RUNNING.md).

## What's in it

- **An API object model**: `owner.api.tracks.add(id, body, { ifMatch })`, one class per area and one method per endpoint, used by the happy path and every negative case alike.
- **Fluent assertions with the exchange**: `res.expectError(422, 'playlist_full')`, and every failure prints the request and response.
- **Contract checks on every response**: content type, error envelope, no secrets, timestamp and duration formats, strong ETags.
- **JSON Schema** (draft 2020-12) for every response shape, shared with the sibling suites.
- **Self-cleaning data**: each case runs in a scope (`AsyncLocalStorage`) that sees every `201` and deletes what was created, even what the API should have refused. A ledger catches crashed processes. One set of fixture users per run, created by node:test's global setup.
- **Native tags** from the design's case IDs (area, category, priority), selected with node:test's tag filter.
- **Known API differences** as strict expected failures, documented in [docs/FINDINGS.md](docs/FINDINGS.md): 10 found, the same as the sibling suites; 9 since fixed, 1 open.
- **Reports**: spec in the terminal, JUnit XML, and Allure 3 through a custom node:test reporter, plus a Markdown summary and quality gate.

## Documentation

| Document                                       | For                                                                                 |
| ---------------------------------------------- | ----------------------------------------------------------------------------------- |
| [docs/RUNNING.md](docs/RUNNING.md)             | Running locally, in GitHub Actions and with act; settings; cleanup; troubleshooting |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)   | How the suite is built and why                                                      |
| [docs/WRITING-TESTS.md](docs/WRITING-TESTS.md) | Adding or changing a case                                                           |
| [docs/FINDINGS.md](docs/FINDINGS.md)           | Where the API differs from the design                                               |
| [docs/COVERAGE.md](docs/COVERAGE.md)           | Every design case and its test (generated)                                          |

## Layout

```
├── src/
│   ├── config.js            settings, dev-only guard
│   ├── http/                HttpClient (fetch), ApiResponse (assertions)
│   ├── contract/            invariants on every response, Ajv, schemas/*.json
│   ├── api/                 Session, RunlistApi, one class per area
│   ├── fixtures/            RunData, TestUser, PlaylistRef, Catalog, Scope, Cleanup, Ledger, lock
│   ├── runner/              endpoint()/testCase() DSL, tags, inventory, global setup
│   ├── reporters/allure.js  node:test → Allure results + summary.json
│   └── assertions.js        order, membership, JWT, soft assertions
├── tests/<area>/*.test.js   one endpoint() per design endpoint, one testCase() per row
├── tests/framework/         self-tests (no API)
├── scripts/                 run-tests.js, summary.js, coverage.js, dev-stack.sh, pipeline.sh
├── .github/workflows/       api-tests.yml (manual)
└── docs/
```
