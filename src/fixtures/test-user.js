/**
 * A user the suite signed up (or the configured admin), logged in. It is a {@link Session}: its
 * token goes with every request sent through `user.api`.
 *
 * `token` logs in again before the 15-minute expiry, so long runs never send a stale fixture token
 * (§3 rule 8). `String(user)` is the username.
 */
import { TOKEN_MAX_AGE_MS } from '../config.js';
import { Session } from '../api/session.js';

export class SetupError extends Error {
  name = 'SetupError';
}

/** Throw a {@link SetupError} unless `response` has one of `statuses`: for setup, not for assertions. */
export function require(response, ...statuses) {
  if (!statuses.includes(response.status)) {
    throw new SetupError(`Test setup failed: ${response.transcript()}`);
  }
  return response;
}

export class TestUser extends Session {
  /** @type {{ access_token: string, refresh_token: string }} */
  #tokens;
  #loggedInAt;

  /**
   * @param {object} init
   * @param {string} init.username
   * @param {string} init.password
   * @param {number} init.userId
   * @param {{ access_token: string, refresh_token: string }} init.tokens
   * @param {number} [init.loggedInAt] epoch ms
   */
  constructor({ username, password, userId, tokens, loggedInAt = Date.now() }) {
    super();
    this.username = username;
    this.userId = userId;
    /** Every password this account had in this run (newest last): for cleanup after a change. */
    this.passwords = [password];
    this.#tokens = tokens;
    this.#loggedInAt = loggedInAt;
    this.deleted = false;
  }

  /** Sign up `username` (email `<username>@example.com`), then log in. */
  static async signUp(username, password, fields = {}) {
    const anon = new Session();
    const body = { username, display_name: username, email: `${username}@example.com`, password, ...fields };
    require(await anon.api.account.signUp(body), 201);
    return TestUser.login(username, password);
  }

  static async login(username, password) {
    const anon = new Session();
    const tokens = require(await anon.api.auth.login({ username, password }), 200).json;
    const me = require(await anon.api.account.me({ token: tokens.access_token }), 200).json;
    return new TestUser({ username, password, userId: me.user_id, tokens });
  }

  get password() {
    return this.passwords.at(-1);
  }

  /** Record a password change made by a test, so cleanup can still log in. */
  set password(value) {
    if (!this.passwords.includes(value)) this.passwords.push(value);
  }

  get email() {
    return `${this.username}@example.com`;
  }

  /**
   * The access token. A getter can't wait for a login, so {@link fresh} renews it: the test
   * wrapper calls it on every run fixture user before each test.
   */
  get token() {
    return this.#tokens.access_token;
  }

  /** The current session's refresh token. */
  get refresh() {
    return this.#tokens.refresh_token;
  }

  /** Log in again if the token is older than 12 minutes. The test wrapper calls it before each test. */
  async fresh() {
    if (Date.now() - this.#loggedInAt > TOKEN_MAX_AGE_MS) await this.relogin();
    return this;
  }

  async relogin() {
    const anon = new Session();
    this.#tokens = require(await anon.api.auth.login({ username: this.username, password: this.password }), 200).json;
    this.#loggedInAt = Date.now();
    return this;
  }

  /** Another, independent login (a second session), without touching this one. */
  async newSession() {
    const anon = new Session();
    return require(await anon.api.auth.login({ username: this.username, password: this.password }), 200).json;
  }

  /**
   * `DELETE /me`; true when the account is gone. Tries the token first, then every known password
   * (a test may have changed it). Never throws: cleanup is best effort.
   */
  async delete() {
    if (this.deleted) return true;
    const status = (await this.api.account.deleteMe({ token: this.#tokens.access_token })).status;
    if (status === 204) return (this.deleted = true);
    this.deleted = await deleteAccount(this.username, this.passwords);
    return this.deleted;
  }

  /** The serializable state: run data travels from the global setup to the test processes. */
  toJSON() {
    return {
      username: this.username,
      passwords: this.passwords,
      userId: this.userId,
      tokens: this.#tokens,
      loggedInAt: this.#loggedInAt,
    };
  }

  static fromJSON({ username, passwords, userId, tokens, loggedInAt }) {
    const user = new TestUser({ username, password: passwords[0], userId, tokens, loggedInAt });
    user.passwords = [...passwords];
    return user;
  }

  toString() {
    return this.username;
  }
}

/**
 * Log in with the first password that works and `DELETE /me`. True when the account is gone or
 * never existed. Never throws.
 */
export async function deleteAccount(username, passwords) {
  const anon = new Session();
  try {
    for (const password of new Set(passwords)) {
      const login = await anon.api.auth.login({ username, password }, { contract: false });
      if (login.status === 200) {
        const r = await anon.api.account.deleteMe({ token: login.json.access_token, contract: false });
        return r.status === 204 || r.status === 401;
      }
    }
    return true; // never created, or already gone
  } catch {
    return false;
  }
}
