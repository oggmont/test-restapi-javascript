/**
 * Base class of the API object model: one subclass per area of API-Design.md (auth, account,
 * playlists…), one method per endpoint. Methods send exactly one request as the session's caller
 * and return the {@link import('../http/response.js').ApiResponse} without asserting anything, so
 * a test uses the same method for the happy path and for every negative case.
 *
 * Every method takes `options` last: `{ query, json, raw, noBody, ifMatch, headers, token }` (see
 * HttpClient). `token` overrides the caller's token (bad, tampered or deleted tokens).
 */
export class Resource {
  /** @param {import('./session.js').Session} session */
  constructor(session) {
    this.session = session;
  }

  /**
   * @param {string} method
   * @param {string} path
   * @param {import('../http/client.js').RequestOptions} [options]
   */
  send(method, path, options) {
    return this.session.request(method, path, options);
  }

  get(path, options) {
    return this.send('GET', path, options);
  }

  post(path, json, options = {}) {
    return this.send('POST', path, withBody(json, options));
  }

  put(path, json, options = {}) {
    return this.send('PUT', path, withBody(json, options));
  }

  patch(path, json, options = {}) {
    return this.send('PATCH', path, withBody(json, options));
  }

  delete(path, options) {
    return this.send('DELETE', path, options);
  }
}

/** A body argument of `undefined` sends none; options' `raw`/`noBody` win over it. */
function withBody(json, options) {
  if (options.raw !== undefined || options.noBody) return options;
  return json === undefined ? options : { ...options, json };
}

/** A path segment, encoded (`BAD NAME` → `BAD%20NAME`). */
export const seg = (value) => encodeURIComponent(String(value));
