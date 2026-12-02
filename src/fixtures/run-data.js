/**
 * The run's shared, read-only data (§4.2–4.5): four users, three playlists and the catalog lookups.
 *
 * The global setup (src/runner/global-setup.js) creates it once for the whole run, before any test
 * process starts, and hands it to every test process as JSON in `RUNLIST_RUN_DATA`. The global
 * teardown deletes the users again; `DELETE /me` cascades to their playlists, collaborations,
 * library and follows. Tests read this data; they never change it (§3 rule 2).
 */
import { randomBytes } from 'node:crypto';
import { settings } from '../config.js';
import { Session } from '../api/session.js';
import { Catalog } from './catalog.js';
import { Cleanup } from './cleanup.js';
import { PlaylistRef } from './playlist-ref.js';
import { SetupError, TestUser, require } from './test-user.js';

/** `{run}`: 6 random lowercase hex characters, new for each run. */
export const newRunId = () => randomBytes(3).toString('hex');

/** The test password of a run: `Test-pass-{run}`. */
export const passwordOf = (run) => `Test-pass-${run}`;

export class RunData {
  /** @type {TestUser | undefined} the configured admin, logged in on first use */
  #admin;

  /** @param {object} init */
  constructor({ run, catalog, owner, editor, viewer, stranger, plPrivate, plPublic, plShared }) {
    Object.assign(this, { run, catalog, owner, editor, viewer, stranger, plPrivate, plPublic, plShared });
  }

  /** `{pw}`: every fixture and fresh user's password. */
  get pw() {
    return passwordOf(this.run);
  }

  /** `{missing}`: a slug or username that doesn't exist. */
  get missing() {
    return `missing-${this.run}`;
  }

  get users() {
    return [this.owner, this.editor, this.viewer, this.stranger].filter(Boolean);
  }

  /**
   * The setup of §4.5. On any failure, deletes what it already created and rethrows.
   * @param {string} run
   * @param {import('./ledger.js').Ledger} [ledger]
   */
  static async create(run, ledger) {
    const data = new RunData({ run });
    try {
      await checkApiIsUp();
      for (const role of ['owner', 'editor', 'viewer', 'stranger']) {
        const username = `t${run}.${role}`;
        ledger?.created(username, [data.pw]);
        data[role] = await TestUser.signUp(username, data.pw);
      }
      data.catalog = await Catalog.resolve();
      data.plPrivate = await data.#playlist(`Hidden ${run}`);
      data.plPublic = await data.#playlist(`Shown ${run}`);
      data.plShared = await data.#playlist(`Shared ${run}`);
      const owner = data.owner.api;
      require(await owner.follows.favorite(data.plPublic.id), 200);
      require(await owner.collaborators.set(data.plShared.id, data.editor.username, { role: 'editor' }), 200, 201);
      require(await owner.collaborators.set(data.plShared.id, data.viewer.username, { role: 'viewer' }), 200, 201);
      // editor follows the owner first, then the stranger (T-USR-04 expects newest first)
      require(await data.editor.api.follows.followUser(data.owner.username), 204);
      require(await data.stranger.api.follows.followUser(data.owner.username), 204);
    } catch (e) {
      await data.close(ledger);
      throw e;
    }
    return data;
  }

  async #playlist(name) {
    const created = require(await this.owner.api.playlists.create({ name, track_ids: this.catalog.t123 }), 201).json;
    return new PlaylistRef({ id: created.playlist_id, name, owner: this.owner, shareToken: created.share_token });
  }

  /** The seed's super user (`APP_ADMIN_USERNAME`, role `admin`), logged in once per process. */
  async admin() {
    const s = settings();
    if (!s.hasAdmin) throw new SetupError('Set APP_ADMIN_USERNAME and APP_ADMIN_PASSWORD to run the admin tests');
    this.#admin ??= await TestUser.login(s.adminUsername, s.adminPassword);
    return this.#admin.fresh();
  }

  /** Log the fixture users in again if their tokens are getting old (§3 rule 8). */
  async refreshTokens() {
    await Promise.all(this.users.map((u) => u.fresh()));
  }

  /** Delete every user of the run. Best effort; returns the warnings. */
  async close(ledger) {
    const cleanup = new Cleanup();
    for (const user of this.users) {
      cleanup.defer(`delete user ${user}`, async () => {
        const gone = await user.delete();
        if (gone) ledger?.deleted(user.username);
        return gone;
      });
    }
    return cleanup.run();
  }

  toJSON() {
    const { run, catalog, owner, editor, viewer, stranger, plPrivate, plPublic, plShared } = this;
    return { run, catalog, owner, editor, viewer, stranger, plPrivate, plPublic, plShared };
  }

  /** Rebuild the run data a test process received from the global setup. */
  static fromJSON(json) {
    const users = {};
    for (const role of ['owner', 'editor', 'viewer', 'stranger']) users[role] = TestUser.fromJSON(json[role]);
    const playlist = (p) => new PlaylistRef({ ...p, owner: users[p.owner.replace(/^t[0-9a-f]+\./, '')] });
    return new RunData({
      run: json.run,
      catalog: new Catalog(json.catalog),
      ...users,
      plPrivate: playlist(json.plPrivate),
      plPublic: playlist(json.plPublic),
      plShared: playlist(json.plShared),
    });
  }
}

async function checkApiIsUp() {
  const { baseUrl } = settings();
  let r;
  try {
    r = await new Session().api.catalog.reference('playlist-roles');
  } catch (e) {
    throw new SetupError(`The dev API at ${baseUrl} doesn't answer (${e.message}). Start it: make stack-up`);
  }
  if (r.status !== 200) throw new SetupError(`The dev API at ${baseUrl} answered ${r.status}. Start it: make stack-up`);
}
