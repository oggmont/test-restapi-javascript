/**
 * The endpoint inventory of API-Test-Design.md §8 and the paged lists of §6, as data for the
 * data-driven cross-cutting tests (X-01, X-02, X-08).
 *
 * Bad-token requests never reach a handler, so the IDs in the protected paths only need the right
 * shape. Paged-list paths are functions of the run data.
 */
import { NIL_UUID } from '../fixtures/constants.js';

/** `–` public · `– / ✓` public for public playlists · `✓` any token, or a role */
export const Auth = Object.freeze({ PUBLIC: '–', MIXED: '– / ✓', TOKEN: '✓' });

const P = Auth.PUBLIC;
const M = Auth.MIXED;
const T = Auth.TOKEN;

/** @type {ReadonlyArray<{ id: string, method: string, path: string, auth: string }>} */
export const ENDPOINTS = Object.freeze(
  [
    ['T-AUTH-01', 'POST', '/auth/login', P],
    ['T-AUTH-02', 'POST', '/auth/refresh', P],
    ['T-AUTH-03', 'POST', '/auth/logout', P],
    ['T-ACC-01', 'POST', '/users', P],
    ['T-ACC-02', 'GET', '/me', T],
    ['T-ACC-03', 'PATCH', '/me', T],
    ['T-ACC-04', 'DELETE', '/me', T],
    ['T-ACC-05', 'PUT', '/me/password', T],
    ['T-ACC-06', 'GET', '/me/playlists', T],
    ['T-ACC-07', 'GET', '/me/feed', T],
    ['T-USR-01', 'GET', '/users/oscargm', P],
    ['T-USR-02', 'GET', '/users/oscargm/playlists', P],
    ['T-USR-03', 'GET', '/users/oscargm/favorites', P],
    ['T-USR-04', 'GET', '/users/oscargm/followers', P],
    ['T-USR-05', 'GET', '/users/oscargm/following', P],
    ['T-PL-01', 'POST', '/playlists', T],
    ['T-PL-02', 'GET', '/playlists/1', M],
    ['T-PL-03', 'PATCH', '/playlists/1', T],
    ['T-PL-04', 'DELETE', '/playlists/1', T],
    ['T-PL-05', 'GET', '/playlists/random', M],
    ['T-PL-06', 'GET', `/playlists/shared/${NIL_UUID}`, P],
    ['T-PL-07', 'POST', '/playlists/1/share-token', T],
    ['T-PL-08', 'POST', '/playlists/1/copy', T],
    ['T-PLT-01', 'GET', '/playlists/1/tracks', M],
    ['T-PLT-02', 'GET', `/playlists/shared/${NIL_UUID}/tracks`, P],
    ['T-PLT-03', 'POST', '/playlists/1/tracks', T],
    ['T-PLT-04', 'POST', '/playlists/1/tracks/move', T],
    ['T-PLT-05', 'DELETE', '/playlists/1/tracks/1', T],
    ['T-PLT-06', 'DELETE', '/playlists/1/tracks?track_id=1', T],
    ['T-COL-01', 'GET', '/playlists/1/collaborators', T],
    ['T-COL-02', 'PUT', '/playlists/1/collaborators/oscargm', T],
    ['T-COL-03', 'DELETE', '/playlists/1/collaborators/oscargm', T],
    ['T-LIB-01', 'GET', '/me/tracks', T],
    ['T-LIB-02', 'PUT', '/me/tracks/1', T],
    ['T-LIB-03', 'DELETE', '/me/tracks/1', T],
    ['T-LIB-04', 'GET', '/me/tracks/contains?ids=1', T],
    ['T-LIB-05', 'GET', '/me/albums', T],
    ['T-LIB-06', 'PUT', '/me/albums/1', T],
    ['T-LIB-07', 'DELETE', '/me/albums/1', T],
    ['T-FOL-01', 'PUT', '/me/following/playlists/1', T],
    ['T-FOL-02', 'DELETE', '/me/following/playlists/1', T],
    ['T-FOL-03', 'PUT', '/me/following/artists/the-beatles', T],
    ['T-FOL-04', 'DELETE', '/me/following/artists/the-beatles', T],
    ['T-FOL-05', 'PUT', '/me/following/users/oscargm', T],
    ['T-FOL-06', 'DELETE', '/me/following/users/oscargm', T],
    ['T-FOL-07', 'GET', '/me/following/artists', T],
    ['T-FOL-08', 'GET', '/me/following/playlists', T],
    ['T-FOL-09', 'GET', '/playlists/1/followers', M],
    ['T-CAT-01', 'GET', '/artists', P],
    ['T-CAT-02', 'GET', '/artists/the-beatles', P],
    ['T-CAT-03', 'GET', '/artists/the-beatles/albums', P],
    ['T-CAT-04', 'GET', '/artists/the-beatles/members', P],
    ['T-CAT-05', 'GET', '/artists/the-beatles/albums/abbey-road', P],
    ['T-CAT-06', 'GET', '/albums/1', P],
    ['T-CAT-07', 'GET', '/albums/1/tracks', P],
    ['T-CAT-08', 'GET', '/tracks?q=daft', P],
    ['T-CAT-09', 'GET', '/tracks/random', P],
    ['T-CAT-10', 'GET', '/tracks/1', P],
    ['T-CAT-11', 'GET', '/songs/1', P],
    ['T-CAT-12', 'GET', '/songs/1/recordings', P],
    ['T-CAT-13', 'GET', '/people/1', P],
    ['T-CAT-14', 'GET', '/genres', P],
    ['T-CAT-15', 'GET', '/genres/1/albums', P],
    ['T-CAT-16', 'GET', '/labels/apple', P],
    ['T-SRC-01', 'GET', '/search?q=beatles', P],
    ['T-REF-01', 'GET', '/reference/countries', P],
    ['T-ADM-01', 'POST', '/admin/artists', T],
    ['T-ADM-02', 'PATCH', '/admin/artists/1', T],
    ['T-ADM-03', 'POST', '/admin/albums', T],
    ['T-ADM-04', 'POST', '/admin/albums/1/tracks', T],
    ['T-ADM-05', 'PUT', '/admin/albums/1/genres', T],
    ['T-ADM-06', 'POST', '/admin/songs/1/credits', T],
    ['T-ADMU-01', 'PUT', '/admin/users/oscargm/role', T],
    ['T-ADMU-02', 'PUT', '/admin/users/oscargm/password', T],
  ].map(([id, method, path, auth]) => Object.freeze({ id, method, path, auth })),
);

if (ENDPOINTS.length !== 74) throw new Error('API-Test-Design.md §8 lists 74 endpoints');

/** Endpoints that need a token for at least some calls (X-01). */
export const PROTECTED = ENDPOINTS.filter((e) => e.auth !== Auth.PUBLIC);
/** Endpoints that need none (X-02). */
export const PUBLIC = ENDPOINTS.filter((e) => e.auth === Auth.PUBLIC);

/**
 * The paged lists (§6): `limit`/`offset`, defaults 20 and 0. `caller` is the fixture user who
 * reads it (`undefined`: anon).
 * @type {ReadonlyArray<{ name: string, path: (d: import('../fixtures/run-data.js').RunData) => string, caller?: string }>}
 */
export const PAGED_LISTS = Object.freeze([
  { name: 'GET /artists', path: () => '/artists' },
  { name: 'GET /artists/{slug}/albums', path: (d) => `/artists/${d.catalog.band}/albums` },
  { name: 'GET /genres/{id}/albums', path: (d) => `/genres/${d.catalog.genreId}/albums` },
  { name: 'GET /tracks?q=', path: () => '/tracks?q=daft' },
  { name: 'GET /users/{u}/playlists', path: (d) => `/users/${d.owner}/playlists` },
  { name: 'GET /users/{u}/followers', path: (d) => `/users/${d.owner}/followers` },
  { name: 'GET /users/{u}/following', path: (d) => `/users/${d.stranger}/following` },
  { name: 'GET /playlists/{id}/tracks', path: (d) => `/playlists/${d.plPublic}/tracks` },
  { name: 'GET /playlists/{id}/followers', path: (d) => `/playlists/${d.plPublic}/followers` },
  { name: 'GET /me/playlists', path: () => '/me/playlists', caller: 'stranger' },
  { name: 'GET /me/feed', path: () => '/me/feed', caller: 'stranger' },
  { name: 'GET /me/tracks', path: () => '/me/tracks', caller: 'stranger' },
  { name: 'GET /me/albums', path: () => '/me/albums', caller: 'stranger' },
  { name: 'GET /me/following/artists', path: () => '/me/following/artists', caller: 'stranger' },
  { name: 'GET /me/following/playlists', path: () => '/me/following/playlists', caller: 'stranger' },
]);
