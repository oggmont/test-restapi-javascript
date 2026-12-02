# Running the tests

Every run targets **dev**: the Docker stack on your machine, or the one the GitHub workflow starts inside its runner. Never prod. The suite refuses to start unless `BASE_URL`'s host is `localhost`, `127.0.0.1`, `::1` or `host.docker.internal` (the last one only so `act` can reach your machine).

- [Prerequisites](#prerequisites)
- [First run](#first-run)
- [Choosing what runs](#choosing-what-runs)
- [Reports](#reports)
- [The pipeline in GitHub Actions](#the-pipeline-in-github-actions)
- [The pipeline on your machine](#the-pipeline-on-your-machine)
- [Settings](#settings)
- [Cleaning up](#cleaning-up)
- [Troubleshooting](#troubleshooting)

## Prerequisites

| Tool                    | For                                 | Check / install                                                                            |
| ----------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------ |
| Node.js **26+**         | everything (`.nvmrc`)               | `node --version`. With nvm: `nvm install` in this folder                                   |
| Docker                  | the dev stack                       | `docker version`                                                                           |
| The sibling repos       | the dev stack                       | `../db-postgresql-runlist` and `../restapi-spring-runlist` (or set `DB_REPO` / `API_REPO`) |
| `act` (optional)        | running the GitHub workflow locally | `brew install act`                                                                         |
| `actionlint` (optional) | checking the workflow file          | `brew install actionlint`                                                                  |

Node 26 is required for node:test's native tags (`--experimental-test-tag-filter`) and global setup (`--test-global-setup`). Nothing is installed globally; `npx` fetches Allure 3 when you build a report.

## First run

```bash
make install      # npm ci: Ajv, ESLint, Prettier
make env          # .env: BASE_URL + the admin credentials of ../restapi-spring-runlist/.env
make stack-up     # DB + API in Docker, or reuse them if the API already answers
make test         # everything but the opt-in admin tests, about a minute with 4 workers
make serve        # build the Allure report and open it
```

`make test` passes while the API still has the differences in [FINDINGS.md](FINDINGS.md): they run as strict expected failures and show as TODO (`⚠`). `make green` leaves them out; `KNOWN_ISSUES=fail make test` makes them fail.

Without Make: `npm test`, `npm run test:smoke`, `TAGS=playlists npm test`, `npm run test:framework`.

## Choosing what runs

Each test carries node:test tags (API-Test-Design.md §7), derived from its case ID: `T-PL-01-H1` is `playlists`, `happy` and `p1`.

| Tag                                                                                                                                 | Meaning                                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `p1`, `p2`, `p3`                                                                                                                    | Priority: every H1 (smoke) · everything else · limits and the cases marked (P3)                                                 |
| `happy`, `unauth`, `invalid`, `empty`, `notfound`, `forbidden`, `precondition`, `conflict`, `limit`                                 | Case category                                                                                                                   |
| `auth`, `account`, `users`, `playlists`, `tracks`, `collaborators`, `library`, `follows`, `catalog`, `search`, `reference`, `cross` | Area                                                                                                                            |
| `admin`                                                                                                                             | Needs the admin password and leaves catalog rows. **Excluded unless `ADMIN=1`** (or `TAGS` names `admin`, or `CASE` an ADM ID). |
| `serial`                                                                                                                            | Compares a shared counter (takes a cross-process lock)                                                                          |
| `known-issue`, `F-01` … `F-10`                                                                                                      | The API differs from the design ([FINDINGS.md](FINDINGS.md))                                                                    |

`TAGS` is a node:test tag expression: `and`, `or`, `not` and parentheses (`&&`, `||`, `!` work too).

| Make                       | Same as                                                                                    |
| -------------------------- | ------------------------------------------------------------------------------------------ |
| `make smoke`               | `TAGS=p1 node scripts/run-tests.js`                                                        |
| `make regression`          | `TAGS='p1 or p2' …`                                                                        |
| `make test`                | everything but admin                                                                       |
| `make green`               | `TAGS='not known-issue' …`                                                                 |
| `make full`                | `ADMIN=1 …`                                                                                |
| `make admin`               | `TAGS=admin ADMIN=1 …`                                                                     |
| `make area AREA=playlists` | `TAGS=playlists …`                                                                         |
| `make serial`              | `TAGS=serial …`                                                                            |
| `make one CASE=T-PL-01-H1` | `CASE=T-PL-01-H1 …` (also `CASE=T-PL-01` for an endpoint, `CASE=X-08`)                     |
| `make rerun`               | `RERUN=1 …`: only what failed or broke in the last run (names from `reports/summary.json`) |
| `make framework`           | the suite's own self-tests; need no API                                                    |
|                            | `node scripts/run-tests.js tests/playlists/pl-03-update.test.js` (one file)                |
|                            | `TAGS='playlists and happy' make test` (any expression)                                    |
|                            | `TAGS=F-03 make test` (one finding's cases)                                                |
|                            | `WORKERS=2 make test` (fewer test files in parallel)                                       |

## Reports

Each run writes:

| File                      | What                                                                                           |
| ------------------------- | ---------------------------------------------------------------------------------------------- |
| terminal                  | the `spec` reporter: every case, known issues as `⚠ … # F-nn`, failures with the HTTP exchange |
| `reports/junit.xml`       | JUnit XML (built-in reporter)                                                                  |
| `reports/allure-results/` | Allure results (this repo's reporter, `src/reporters/allure.js`)                               |
| `reports/summary.json`    | every result, for `make summary`                                                               |

- `make report` builds the Allure 3 report into `reports/allure-report/index.html` (a single file); `make serve` builds and opens it; `make open` reopens the last one. The first build downloads `allure@3` through `npx`.
- In Allure, group by epic (area) → feature (endpoint, e.g. `T-PL-01 POST /playlists`) → story (category). The category _Known API differences_ lists the known issues, each linked to its finding.
- `make summary` prints the Markdown summary of the last run and applies the quality gate (exit 1 on any failed or broken test).
- `make coverage` regenerates [COVERAGE.md](COVERAGE.md): every design case and the test that covers it. It reads `../design-system-runlist/API-Test-Design.md`.

## The pipeline in GitHub Actions

`.github/workflows/api-tests.yml` runs **only when triggered by hand**:

- GitHub → **Actions** → **API tests** → **Run workflow**, or
- `gh workflow run api-tests.yml -f tags=p1`
- `gh workflow run api-tests.yml -f admin=true -f fail_on_known_issues=true -f api_ref=my-branch`
- follow it: `gh run watch`, then `gh run download <run-id> -n allure-report` and open `index.html`.

| Input                  | Default | Meaning                                                                        |
| ---------------------- | ------- | ------------------------------------------------------------------------------ |
| `tags`                 | _(all)_ | Tag expression: `p1`, `p1 or p2`, `playlists and not limit`                    |
| `admin`                | `false` | Also run the admin tests (the stack is thrown away afterwards anyway)          |
| `fail_on_known_issues` | `false` | Known differences fail the run                                                 |
| `workers`              | `4`     | Test files in parallel                                                         |
| `api_ref`, `db_ref`    | `main`  | Branch, tag or SHA of restapi-spring-runlist and db-postgresql-runlist to test |

What it does:

1. Checks out this repo and the two stack repos at the chosen refs.
2. Writes throwaway `.env` files: a random JWT secret, a random admin password (masked), nothing from prod.
3. Builds the API image with a GitHub Actions layer cache, then starts PostgreSQL (which loads the seed) and the API with `scripts/dev-stack.sh`.
4. Sets up Node from `.nvmrc` (npm cache on `package-lock.json`), runs `npm ci`, ESLint and the framework self-tests.
5. Runs the API tests against `http://localhost:8081/api/v1` inside the runner.
6. Builds the Allure report and uploads it as the **allure-report** artifact (plus **test-results**: raw Allure results, JUnit XML, summary), kept 14 days.
7. Writes the summary to the run page and applies the quality gate.
8. Stops the stack and deletes its volumes.

The repos `oggmont/db-postgresql-runlist` and `oggmont/restapi-spring-runlist` must be readable by the workflow's token (public, or add a token with access).

## The pipeline on your machine

Two ways, for two needs:

**`make pipeline`**: the workflow's steps as a script (`scripts/pipeline.sh`), on your machine and against your dev stack. Fast (about a minute and a half); use it before pushing.

```bash
make pipeline
TAGS=p1 make pipeline                 # smoke only
ADMIN=1 make pipeline                 # admin tests too
KNOWN_ISSUES=fail make pipeline       # strict gate
WORKERS=2 make pipeline
```

**`make act`**: the workflow file itself, run by [act](https://nektosact.com) in a container. Use it to test changes to `api-tests.yml`. Under act the workflow skips the steps that would start a second stack (their container names would clash with yours), points the tests at your running stack through `host.docker.internal`, and reuses your `node_modules`. `--env-file .env` passes your admin credentials.

```bash
make stack-up
make act                       # everything but admin
make act TAGS=p1               # smoke
make act-list                  # what act would run
actionlint                     # check the workflow file
```

The first `act` run downloads its runner image (`catthehacker/ubuntu:act-latest`, about 2 GB; `.actrc` picks it). `--bind` mounts this folder into the container, so `reports/` lands in your working tree as after a normal run. The two artifact uploads are skipped under act: its artifact server doesn't support `actions/upload-artifact` v7.

## Settings

Read in this order: environment variable, `.env`, default.

| Name                       | Default                        | Meaning                                                                         |
| -------------------------- | ------------------------------ | ------------------------------------------------------------------------------- |
| `BASE_URL`                 | `http://localhost:8081/api/v1` | The API under test. Dev hosts only.                                             |
| `APP_ADMIN_USERNAME`       | –                              | The seed's super user (`oscargm`), for the admin tests                          |
| `APP_ADMIN_PASSWORD`       | –                              | Its password, as in the API's `.env`. Without it, admin cases skip.             |
| `APP_JWT_ACCESS_TOKEN_TTL` | –                              | Set it (e.g. `1m`) only when the API runs with the same short TTL; enables X-09 |
| `TAGS`                     | –                              | Tag expression (see above)                                                      |
| `CASE`                     | –                              | A case or endpoint ID (`--test-name-pattern`)                                   |
| `ADMIN`                    | `0`                            | `1`: include the admin cases                                                    |
| `KNOWN_ISSUES`             | `xfail`                        | `fail`: known differences fail                                                  |
| `WORKERS`                  | `4`                            | Test files in parallel                                                          |
| `RERUN`                    | `0`                            | `1`: only what failed last time                                                 |
| `REQUEST_TIMEOUT_MS`       | `30000`                        | Per-request timeout; raise it on a busy machine                                 |

To run X-09: set `APP_JWT_ACCESS_TOKEN_TTL=1m` in `../restapi-spring-runlist/.env` and here, restart the API (`make restart` there), then `make one CASE=X-09`. It waits about a minute. Remove the setting afterwards.

## Cleaning up

- Each case deletes what it created, newest first, whether it passed or not. That includes accounts and playlists the API created when it should have refused them: the case's scope sees every `201`. The run deletes its four fixture users at the end; `DELETE /me` cascades to their playlists, library and follows. A normal run leaves nothing behind.
- If a test process dies, the run's ledger (`reports/.ledger/<run>.jsonl`) still lists its accounts, and the global teardown deletes them.
- A run you killed outright can leave users named `t<6 hex>.<role>`: `make sweep` deletes them from the dev database. That also removes leftovers of the sibling suites, which use the same naming.
- The `admin` cases create artists and albums (named `Test Artist <run>…`, `Test Album <run>…`, `Promoted <run>`…) that the API can't delete. `make stack-reset` reloads the seed, which removes them along with everything else in the dev database.

## Troubleshooting

| Symptom                                                  | Cause, fix                                                                                                         |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `Refusing to run: BASE_URL=… is not the local dev stack` | By design. Point `BASE_URL` at localhost.                                                                          |
| `The dev API at … doesn't answer`                        | Start it: `make stack-up`; check `make stack-status`, `docker logs music-api`.                                     |
| `No run data: start the tests through the runner`        | You ran `node --test tests/…` directly. Use `node scripts/run-tests.js tests/…` or `make one`.                     |
| Admin cases show as skipped                              | Set `APP_ADMIN_USERNAME` / `APP_ADMIN_PASSWORD` (`make env`) and run with `ADMIN=1`.                               |
| `TimeoutError` on sign-up or login                       | The machine is overloaded (bcrypt is CPU-bound). Lower `WORKERS`, raise `REQUEST_TIMEOUT_MS`.                      |
| `XPASS(strict) … remove knownIssue`                      | The API now matches the design: remove the option from the test and the row from FINDINGS.md.                      |
| `ContractViolation: …`                                   | A response broke a §6 rule (content type, envelope, secrets, timestamps, ETag): a product finding, not a test bug. |
| `make coverage` fails                                    | A design case has no test, or `../design-system-runlist` isn't next to this repo.                                  |
