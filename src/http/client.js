/**
 * The one way the suite talks to the API: Node's built-in `fetch`, JSON in and out, a timeout on
 * every request, the contract invariants checked on every response, and observers that see every
 * exchange (the resource tracker uses them to delete what tests create).
 */
import { REQUEST_TIMEOUT_MS, assertDev, settings } from '../config.js';
import { checkContract } from '../contract/invariants.js';
import { ApiResponse } from './response.js';

/**
 * @typedef {object} RequestOptions
 * @property {string} [token]            sends `Authorization: Bearer <token>`
 * @property {Record<string, unknown> | string} [query]  object (undefined values left out) or a raw query string
 * @property {unknown} [json]            a body, serialized as JSON
 * @property {string} [raw]              a body sent as is (malformed JSON, text/plain…)
 * @property {boolean} [noBody]          `Content-Type: application/json` and no body (E1 "no body")
 * @property {string} [contentType]      overrides the Content-Type
 * @property {string} [ifMatch]          sends `If-Match`
 * @property {Record<string, string>} [headers]
 * @property {boolean} [contract]        false: skip the contract invariants for this response
 */

/** @type {Set<(response: ApiResponse) => void>} */
const observers = new Set();

/** Call `fn` with every response any client receives in this process. Returns an unsubscribe function. */
export function observeResponses(fn) {
  observers.add(fn);
  return () => observers.delete(fn);
}

export class HttpClient {
  /** @param {{ baseUrl?: string, timeoutMs?: number }} [options] */
  constructor({ baseUrl = settings().baseUrl, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
    assertDev(baseUrl); // second lock: a client can't be built for anything but dev
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.origin = new URL(this.baseUrl).origin;
    this.timeoutMs = timeoutMs;
  }

  /**
   * @param {string} method
   * @param {string} path  relative to the base URL (`/playlists/1`), or an absolute URL on the same origin
   * @param {RequestOptions} [options]
   * @returns {Promise<ApiResponse>}
   */
  async request(method, path, options = {}) {
    const url = this.#url(path, options.query);
    const headers = { Accept: 'application/json', ...options.headers };
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    if (options.ifMatch !== undefined) headers['If-Match'] = options.ifMatch;
    let body;
    if (options.raw !== undefined) {
      body = options.raw;
      headers['Content-Type'] ??= 'application/json';
    } else if (options.json !== undefined) {
      body = JSON.stringify(options.json);
      headers['Content-Type'] ??= 'application/json';
    } else if (options.noBody) {
      headers['Content-Type'] ??= 'application/json';
    }
    if (options.contentType) headers['Content-Type'] = options.contentType;

    const started = performance.now();
    let res;
    try {
      res = await fetch(url, {
        method,
        headers,
        body,
        redirect: 'manual',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (e) {
      const reason = e.cause?.code ?? e.name;
      throw new Error(`${method} ${url} failed (${reason}). Is the dev stack up? Run: make stack-up`, { cause: e });
    }
    const text = await res.text();
    const request = { method, url, headers: redact(headers), body };
    // not enumerable: never printed, but the resource tracker can delete as the same caller
    Object.defineProperty(request, 'token', { value: options.token, enumerable: false });
    const response = new ApiResponse({
      request,
      status: res.status,
      headers: res.headers,
      text,
      durationMs: performance.now() - started,
    });
    for (const observer of observers) observer(response);
    if (options.contract !== false) checkContract(response);
    return response;
  }

  #url(path, query) {
    const url = /^https?:\/\//.test(path) ? new URL(path) : new URL(this.baseUrl + path);
    if (url.origin !== this.origin) throw new Error(`Refusing to send a request off the dev stack: ${url}`);
    if (typeof query === 'string') {
      url.search = query.replace(/^\?/, '');
    } else if (query) {
      for (const [name, value] of Object.entries(query)) {
        if (value === undefined) continue;
        for (const v of [value].flat()) url.searchParams.append(name, String(v));
      }
    }
    return url.toString();
  }
}

function redact(headers) {
  const copy = { ...headers };
  if (copy.Authorization) copy.Authorization = `Bearer …${copy.Authorization.slice(-6)}`;
  return copy;
}
