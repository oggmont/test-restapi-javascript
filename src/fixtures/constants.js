/** Placeholders of API-Test-Design.md §4.1 and the API's limits. */

/** `{missing_id}`: a numeric ID that doesn't exist. */
export const MISSING_ID = 999999999;
/** `{stale}`: an `If-Match` that doesn't match the current version (P1). */
export const STALE_ETAG = '"999999"';
/** `{bad_token}` (U2). */
export const BAD_TOKEN = 'not-a-jwt';
/** A well-formed share token nobody has. */
export const NIL_UUID = '00000000-0000-0000-0000-000000000000';
/** Playlists a user may own; tracks a playlist may hold (PL-05, PLT-07). */
export const PLAYLIST_LIMIT = 20;
/** Favorites a user may have (G-01). */
export const FAVORITE_LIMIT = 5;
/** Access token and refresh token lifetimes in seconds (AUTH-09, AUTH-10). */
export const ACCESS_TTL_S = 900;
export const REFRESH_TTL_S = 1_209_600;

/**
 * Strings for limit cases: `text.x(121)` is 121 × `x`; `text.e(37)` is 37 × `é` (74 bytes in
 * UTF-8); `text.ids(101)` is `"1,2,…,101"`.
 */
export const text = Object.freeze({
  x: (n) => 'x'.repeat(n),
  e: (n) => 'é'.repeat(n),
  ids: (n) => Array.from({ length: n }, (_, i) => i + 1).join(','),
});

/** The `{tampered_token}` of a valid token: its last 4 characters changed (a bad signature). */
export function tamper(token) {
  const tail = [...token.slice(-4)].map((c) => (c === 'A' ? 'B' : 'A')).join('');
  return token.slice(0, -4) + tail;
}
