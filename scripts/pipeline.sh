#!/usr/bin/env bash
# The GitHub workflow's steps, run on this machine against the local dev stack:
#   1. lint and framework self-tests (no API)   2. start the dev stack (or reuse it)
#   3. run the API tests   4. build the Allure report   5. summary and quality gate
#
#   TAGS=p1 scripts/pipeline.sh                      # smoke only (any tag expression)
#   ADMIN=1 scripts/pipeline.sh                      # admin tests too
#   KNOWN_ISSUES=fail scripts/pipeline.sh            # known API differences fail the run
#   WORKERS=2 scripts/pipeline.sh                    # test files in parallel (default 4)
set -euo pipefail
cd "$(dirname "$0")/.."

export TAGS="${TAGS:-}" ADMIN="${ADMIN:-0}" WORKERS="${WORKERS:-4}" KNOWN_ISSUES="${KNOWN_ISSUES:-xfail}"

step() { printf '\n\033[1;35m==> %s\033[0m\n' "$*"; }

step "1/5 Dependencies, lint and framework self-tests (no API)"
[[ -d node_modules ]] || npm ci
npx eslint .
node --test --test-reporter=dot "tests/framework/**/*.test.js"

step "2/5 Dev stack"
scripts/dev-stack.sh up

step "3/5 API tests (tags: ${TAGS:-all}, admin=$ADMIN, known issues → $KNOWN_ISSUES)"
# A failing test must not stop the report from being built: step 5 is the gate.
node scripts/run-tests.js || true

step "4/5 Allure report"
npx --yes allure@3 generate reports/allure-results >/dev/null
echo "Report: file://$PWD/reports/allure-report/index.html  (or: make open)"

step "5/5 Summary and quality gate"
node scripts/summary.js
