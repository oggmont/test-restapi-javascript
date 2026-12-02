/**
 * A caller of the API: anonymous, or a logged-in user (see fixtures/test-user.js). The session
 * adds its token to every request; `session.api.<area>.<endpoint>()` sends one request as it.
 *
 *   await anon.api.playlists.read(id);              // no Authorization header
 *   await owner.api.playlists.read(id);             // Bearer <owner's token>
 *   await owner.request('GET', '/playlists/abc');   // anything the object model doesn't cover
 */
import { HttpClient } from '../http/client.js';
import {
  AccountApi,
  AdminApi,
  AuthApi,
  CatalogApi,
  CollaboratorsApi,
  FollowsApi,
  LibraryApi,
  PlaylistTracksApi,
  PlaylistsApi,
  UsersApi,
} from './endpoints.js';

/** One client per process: keep-alive connections are shared by every session. */
let sharedClient;
export const httpClient = () => (sharedClient ??= new HttpClient());

export class RunlistApi {
  /** @param {Session} session */
  constructor(session) {
    this.auth = new AuthApi(session);
    this.account = new AccountApi(session);
    this.users = new UsersApi(session);
    this.playlists = new PlaylistsApi(session);
    this.tracks = new PlaylistTracksApi(session);
    this.collaborators = new CollaboratorsApi(session);
    this.library = new LibraryApi(session);
    this.follows = new FollowsApi(session);
    this.catalog = new CatalogApi(session);
    this.admin = new AdminApi(session);
  }
}

export class Session {
  #api;

  /** @param {HttpClient} [client] */
  constructor(client = httpClient()) {
    this.client = client;
  }

  /** The anonymous caller: sends no `Authorization` header. */
  static anonymous() {
    return new Session();
  }

  /** The token sent with each request; `undefined` for anon. Subclasses override it. */
  get token() {
    return undefined;
  }

  get api() {
    return (this.#api ??= new RunlistApi(this));
  }

  /**
   * @param {string} method
   * @param {string} path
   * @param {import('../http/client.js').RequestOptions} [options]
   */
  request(method, path, options = {}) {
    const token = 'token' in options ? options.token : this.token;
    return this.client.request(method, path, { ...options, token });
  }

  toString() {
    return 'anon';
  }
}

/** A session with a fixed token (bad, tampered or a deleted account's token). */
export class TokenSession extends Session {
  #token;

  constructor(token, client) {
    super(client);
    this.#token = token;
  }

  get token() {
    return this.#token;
  }

  toString() {
    return 'token';
  }
}
