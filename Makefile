# Runlist API tests (Node.js built-ins: node:test + fetch + node:assert, JSON Schema with Ajv).
# `make help` lists the commands; docs/RUNNING.md explains them. Needs Node.js 26+ and Docker.
SHELL := /bin/bash
RUN := node scripts/run-tests.js
WORKERS ?= 4
export WORKERS
REPORT := reports/allure-report/index.html

.DEFAULT_GOAL := help
.PHONY: help install env stack-up stack-down stack-status stack-reset sweep \
        test smoke regression full green area admin serial one rerun framework \
        report serve open summary coverage lint format pipeline act act-list clean

help: ## List the commands
	@grep -E '^[a-z-]+:.*##' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  \033[36m%-13s\033[0m %s\n", $$1, $$2}'

install: ## Install the locked dependencies (package-lock.json)
	npm ci

env: ## Create .env, taking the admin credentials from ../restapi-spring-runlist/.env
	@test ! -f .env || { echo ".env already exists"; exit 1; }
	@{ echo "# Local settings (git-ignored). See .env.example."; \
	   grep -E '^BASE_URL=' .env.example; \
	   grep -E '^APP_ADMIN_(USERNAME|PASSWORD)=' ../restapi-spring-runlist/.env 2>/dev/null || grep -E '^APP_ADMIN_' .env.example; } > .env
	@chmod 600 .env && echo "Created .env (admin password copied, not shown)."

# ---- dev stack ---------------------------------------------------------------------------------
stack-up: ## Start the local dev stack (DB + API in Docker), or reuse it if it's running
	scripts/dev-stack.sh up

stack-down: ## Stop the dev stack (keeps the data)
	scripts/dev-stack.sh down

stack-status: ## Show the dev stack and whether the API answers
	scripts/dev-stack.sh status

stack-reset: ## Reload the seed and restart the API (also removes the admin tests' catalog rows)
	scripts/dev-stack.sh reset

sweep: ## Delete leftover test users of interrupted runs (dev DB only)
	scripts/dev-stack.sh sweep

# ---- tests -------------------------------------------------------------------------------------
test: ## Everything but the opt-in admin tests (the default run)
	$(RUN)

smoke: ## p1: every H1 (each endpoint's happy path)
	TAGS=p1 $(RUN)

regression: ## p1 + p2: every build
	TAGS='p1 or p2' $(RUN)

full: ## Everything, admin included (needs APP_ADMIN_PASSWORD; leaves catalog rows)
	ADMIN=1 $(RUN)

green: ## Everything except admin and the known API differences (docs/FINDINGS.md)
	TAGS='not known-issue' $(RUN)

area: ## One area: make area AREA=playlists (auth, account, users, tracks, catalog, cross…)
	TAGS='$(AREA)' $(RUN)

admin: ## Only the admin tests (opt-in)
	TAGS=admin ADMIN=1 $(RUN)

serial: ## Only the tests that compare shared counters
	TAGS=serial $(RUN)

one: ## One case or endpoint by ID: make one CASE=T-PL-01-H1 (or CASE=T-PL-01, CASE=X-08)
	CASE='$(CASE)' $(RUN)

rerun: ## Run again only what failed or broke last time (from reports/summary.json)
	RERUN=1 $(RUN)

framework: ## The framework's own self-tests (no API needed)
	node --test --test-reporter=spec "tests/framework/**/*.test.js"

# ---- reports -----------------------------------------------------------------------------------
report: ## Build the Allure 3 report from the last run (reports/allure-report)
	npx --yes allure@3 generate reports/allure-results
	@echo "Open: $(REPORT)"

serve: report ## Build the Allure report and open it
	@$(MAKE) --no-print-directory open

open: ## Open the last built report
	open $(REPORT) 2>/dev/null || xdg-open $(REPORT)

summary: ## Markdown summary of the last run + quality gate
	node scripts/summary.js

coverage: ## Map every design case to its test (docs/COVERAGE.md)
	node scripts/coverage.js --write docs/COVERAGE.md

# ---- quality -----------------------------------------------------------------------------------
lint: ## ESLint + Prettier (code, docs, workflow) + actionlint (workflow)
	npx eslint .
	npx prettier --check .
	@command -v actionlint >/dev/null && actionlint || echo "actionlint not installed: skipped"

format: ## Format the code and docs
	npx prettier --write .
	npx eslint --fix .

# ---- pipeline ----------------------------------------------------------------------------------
pipeline: ## Run the CI pipeline locally: self-tests, stack, tests, report, summary + gate
	scripts/pipeline.sh

act: ## Run the GitHub workflow itself locally with act (stack must be up); results land in reports/
	act workflow_dispatch -W .github/workflows/api-tests.yml \
	  --input tags="$(TAGS)" --input admin=false \
	  --env-file .env --bind

act-list: ## Show the workflow's jobs as act sees them
	act workflow_dispatch -W .github/workflows/api-tests.yml -l

clean: ## Delete reports
	rm -rf reports
