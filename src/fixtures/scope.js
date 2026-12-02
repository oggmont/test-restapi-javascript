/**
 * What one test creates (§4.2 `fresh`, §4.3 `pl_fresh`), and the guarantee that it is deleted
 * right after the test, newest first, whether the test passed or not.
 *
 * Deletion doesn't depend on tests remembering to clean up. The scope is the test's
 * AsyncLocalStorage store, and it sees every response the test receives (the client's observer):
 *
 * - `POST /users` → 201: the new account is deleted after the test (and written to the run's
 *   ledger first, so a killed process can't leak it);
 * - `POST /playlists`, `POST /playlists/{id}/copy` → 201: the playlist is deleted, as its creator;
 * - `PUT /me/password`, `PUT /admin/users/{u}/password` → 204: cleanup learns the new password.
 *
 * So a negative test that wrongly gets a `201` still leaves nothing behind. Catalog rows of the
 * admin tests can't be deleted through the API; they stay until `make stack-reset` (§3 rule 7).
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { observeResponses } from '../http/client.js';
import { TokenSession } from '../api/session.js';
import { Cleanup } from './cleanup.js';
import { FAVORITE_LIMIT } from './constants.js';
import { Ledger } from './ledger.js';
import { PlaylistRef } from './playlist-ref.js';
import { TestUser, deleteAccount, require } from './test-user.js';

/** @type {AsyncLocalStorage<Scope>} */
const current = new AsyncLocalStorage();
observeResponses((response) => current.getStore()?.observe(response));

/** Unique within the run although many processes share it: a per-process tag plus a counter. */
const processTag = (process.pid % 46656).toString(36).padStart(3, '0');
let counter = 0;

export class Scope {
  cleanup = new Cleanup();
  /** username → { passwords, user? }: the accounts this test created */
  #accounts = new Map();
  #ledger = Ledger.current();

  /** @param {import('./run-data.js').RunData} data */
  constructor(data) {
    this.data = data;
  }

  /** Run `fn` as this scope: every response it receives is observed. */
  run(fn) {
    return current.run(this, fn);
  }

  /** A name nobody has in this run: `t{run}.<prefix><process><n>`, at most 30 characters. */
  uniqueName(prefix) {
    counter += 1;
    return `t${this.data.run}.${prefix}${processTag}${counter}`;
  }

  // --------------------------------------------------------------------------------- users

  /** `fresh`: a new user `t{run}.f…`, signed up and logged in. Deleted after the test. */
  async user(prefix = 'f') {
    const username = this.uniqueName(prefix);
    // Registered before the request: a sign-up that times out on our side may still succeed.
    const account = this.#createdAccount({ username, password: this.data.pw });
    account.user = await TestUser.signUp(username, this.data.pw);
    return account.user;
  }

  /**
   * Credentials for a sign-up the test sends itself (T-ACC-01): `t{run}.s…`. If the API creates
   * the account, even when it should have refused, it is deleted after the test.
   */
  account() {
    const username = this.uniqueName('s');
    this.#createdAccount({ username, password: this.data.pw });
    return { username, password: this.data.pw, email: `${username}@example.com` };
  }

  /** A fresh user who already owns `count` empty playlists (20: the limit). */
  async userWithPlaylists(count) {
    const user = await this.user();
    for (let i = 1; i <= count; i++) {
      require(await user.api.playlists.create({ name: `Filler ${this.data.run} ${i}` }), 201);
    }
    return user;
  }

  // ----------------------------------------------------------------------------- playlists

  /**
   * A private playlist of `owner`, by default with `{t1}`, `{t2}`, `{t3}`. Deleted after the test.
   * @param {TestUser} owner
   * @param {{ tracks?: number[], name?: string }} [options]
   */
  async playlist(owner, { tracks = this.data.catalog.t123, name } = {}) {
    name ??= `Fresh ${this.data.run} ${++counter}`;
    const created = require(await owner.api.playlists.create({ name, track_ids: tracks }), 201).json;
    return new PlaylistRef({ id: created.playlist_id, name, owner, shareToken: created.share_token });
  }

  /** `pl_fresh` of §9.5: the owner's, with editor as editor and viewer as viewer. */
  async sharedPlaylist(options) {
    const { owner, editor, viewer } = this.data;
    const playlist = await this.playlist(owner, options);
    require(await owner.api.collaborators.set(playlist.id, editor.username, { role: 'editor' }), 201);
    require(await owner.api.collaborators.set(playlist.id, viewer.username, { role: 'viewer' }), 201);
    return playlist;
  }

  /** `user` favorites `playlist`, which makes it public. */
  async favorite(user, playlist, body) {
    require(await user.api.follows.favorite(playlist.id, body), 200);
    return playlist;
  }

  /** A fresh user who owns playlists named `names` and favorited them in that order. */
  async favoritedInOrder(...names) {
    const user = await this.user();
    const playlists = [];
    for (const name of names)
      playlists.push(await this.favorite(user, await this.playlist(user, { tracks: [], name })));
    return { user, playlists };
  }

  /** A fresh user with 5 favorites (5 own playlists, now public) and a 6th, private playlist. */
  async atFavoriteLimit() {
    const user = await this.user();
    const favorites = [];
    for (let i = 1; i <= FAVORITE_LIMIT; i++) {
      favorites.push(await this.favorite(user, await this.playlist(user, { tracks: [], name: `Fav ${i}` })));
    }
    return { user, favorites, spare: await this.playlist(user, { tracks: [], name: 'Spare' }) };
  }

  // ------------------------------------------------------------------------------- tracker

  /** @param {import('../http/response.js').ApiResponse} response */
  observe(response) {
    const { method, url, body, token } = response.request;
    const path = new URL(url).pathname.replace(/^\/api\/[^/]+/, '');
    if (method === 'POST' && response.status === 201) {
      if (path === '/users') this.#createdAccount(parse(body));
      else if (/^\/playlists(\/\d+\/copy)?$/.test(path)) this.#createdPlaylist(response.json?.playlist_id, token);
    } else if (method === 'PUT' && response.status === 204) {
      if (path === '/me/password') this.#passwordChanged(this.#accountByToken(token), parse(body).new_password);
      const admin = path.match(/^\/admin\/users\/([^/]+)\/password$/);
      if (admin) this.#passwordChanged(decodeURIComponent(admin[1]), parse(body).password);
    }
  }

  /** Register an account for deletion (idempotent): before its sign-up is sent, or when a 201 shows it. */
  #createdAccount({ username, password }) {
    if (!username) return undefined;
    const known = this.#accounts.get(username);
    if (known) {
      if (password && !known.passwords.includes(password)) known.passwords.push(password);
      return known;
    }
    const account = { passwords: [password], user: undefined };
    this.#accounts.set(username, account);
    this.#ledger?.created(username, account.passwords);
    this.cleanup.defer(`delete user ${username}`, async () => {
      let gone;
      if (account.user) {
        for (const password of account.passwords) account.user.password = password;
        gone = await account.user.delete();
      } else {
        gone = await deleteAccount(username, account.passwords);
      }
      if (gone) this.#ledger?.deleted(username);
      return gone;
    });
    return account;
  }

  #createdPlaylist(id, token) {
    if (!id) return;
    const creator = new TokenSession(token);
    this.cleanup.defer(`delete playlist ${id}`, async () => {
      // 404: deleted by the test; 401: its owner went first (cascade)
      const r = await creator.api.playlists.remove(id, { contract: false });
      return [204, 404, 401].includes(r.status);
    });
  }

  #accountByToken(token) {
    for (const [username, account] of this.#accounts) if (account.user?.token === token) return username;
    for (const user of this.data.users) if (user.token === token) return user.username;
    return undefined;
  }

  #passwordChanged(username, password) {
    if (!username || !password) return;
    const account = this.#accounts.get(username);
    if (account) account.passwords.push(password);
    const fixture = this.data.users.find((u) => u.username === username);
    if (fixture) fixture.password = password;
    this.#ledger?.password(username, password);
  }

  /** Delete everything, newest first. */
  close() {
    return this.cleanup.run();
  }
}

function parse(body) {
  try {
    return JSON.parse(body ?? '{}') ?? {};
  } catch {
    return {};
  }
}
