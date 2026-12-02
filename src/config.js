/**
 * Settings, and the guarantee that the suite only ever reaches the local dev stack
 * (API-Test-Design.md §2: "Never run the suite against prod").
 *
 * Values come from the environment. The runner (scripts/run-tests.js) starts Node with
 * `--env-file-if-exists=.env`, so `.env` fills in what the environment doesn't set.
 */

export const DEFAULT_BASE_URL = 'http://localhost:8081/api/v1';

/**
 * The only hosts the suite talks to. `host.docker.internal` exists so that `act` (the GitHub
 * workflow run locally in a container) can reach the developer's own dev stack.
 */
export const DEV_HOSTS = Object.freeze(['localhost', '127.0.0.1', '[::1]', '::1', 'host.docker.internal']);

/** Access tokens live 15 minutes; users log in again after 12 (§3 rule 8). */
export const TOKEN_MAX_AGE_MS = 12 * 60 * 1000;

/** Per-request timeout (`REQUEST_TIMEOUT_MS`): bcrypt makes sign-up and login slow on a busy machine. */
export const REQUEST_TIMEOUT_MS = Number(process.env.REQUEST_TIMEOUT_MS) || 30_000;

export class NotDevError extends Error {
  name = 'NotDevError';
}

/**
 * Refuse any URL that isn't the local dev stack. Never bypass this.
 * @param {string} baseUrl
 */
export function assertDev(baseUrl) {
  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new NotDevError(`Refusing to run: BASE_URL=${JSON.stringify(baseUrl)} is not a URL.`);
  }
  if (!['http:', 'https:'].includes(url.protocol) || !DEV_HOSTS.includes(url.hostname)) {
    throw new NotDevError(
      `Refusing to run: BASE_URL=${JSON.stringify(baseUrl)} is not the local dev stack. ` +
        `Allowed hosts: ${DEV_HOSTS.join(', ')}. The suite never runs against prod.`,
    );
  }
}

/** Settings of this run, read once per process. The admin password is never part of `toString`. */
export class Settings {
  /** @param {Record<string, string | undefined>} env */
  constructor(env = process.env) {
    const get = (name) => (env[name] ?? '').trim() || undefined;
    this.baseUrl = (get('BASE_URL') ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    assertDev(this.baseUrl);
    this.adminUsername = get('APP_ADMIN_USERNAME');
    // non-enumerable: never printed by console.log, util.inspect or JSON.stringify
    Object.defineProperty(this, 'adminPassword', { value: get('APP_ADMIN_PASSWORD'), enumerable: false });
    /** Set only when the API runs with the same short TTL (enables X-09). */
    this.accessTokenTtl = get('APP_JWT_ACCESS_TOKEN_TTL');
    /** `fail`: known API differences fail like any other test (docs/FINDINGS.md). */
    this.knownIssues = get('KNOWN_ISSUES') === 'fail' ? 'fail' : 'xfail';
  }

  get hasAdmin() {
    return Boolean(this.adminUsername && this.adminPassword);
  }

  /** `http://localhost:8081`: the base URL without the `/api/v1` path (X-04, X-11). */
  get origin() {
    return new URL(this.baseUrl).origin;
  }

  toString() {
    return `Settings(${this.baseUrl}, admin ${this.hasAdmin ? 'set' : 'not set'})`;
  }
}

/** @type {Settings | undefined} */
let current;

/** The settings of this process (validated: throws {@link NotDevError} for a non-dev BASE_URL). */
export function settings() {
  current ??= new Settings();
  return current;
}
