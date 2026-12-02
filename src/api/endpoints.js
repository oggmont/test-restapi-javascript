/**
 * The endpoints of API-Design.md, one class per area (API-Test-Design.md §8 inventory). Paths are
 * relative to `BASE_URL` (`http://localhost:8081/api/v1`).
 */
import { Resource, seg } from './resource.js';

export class AuthApi extends Resource {
  /** T-AUTH-01 `POST /auth/login` */
  login(body, options) {
    return this.post('/auth/login', body, options);
  }

  /** T-AUTH-02 `POST /auth/refresh` */
  refresh(body, options) {
    return this.post('/auth/refresh', body, options);
  }

  /** T-AUTH-03 `POST /auth/logout` */
  logout(body, options) {
    return this.post('/auth/logout', body, options);
  }
}

export class AccountApi extends Resource {
  /** T-ACC-01 `POST /users` (sign up) */
  signUp(body, options) {
    return this.post('/users', body, options);
  }

  /** T-ACC-02 `GET /me` */
  me(options) {
    return this.get('/me', options);
  }

  /** T-ACC-03 `PATCH /me` */
  update(body, options) {
    return this.patch('/me', body, options);
  }

  /** T-ACC-04 `DELETE /me` */
  deleteMe(options) {
    return this.delete('/me', options);
  }

  /** T-ACC-05 `PUT /me/password` */
  changePassword(body, options) {
    return this.put('/me/password', body, options);
  }

  /** T-ACC-06 `GET /me/playlists` */
  playlists(query, options = {}) {
    return this.get('/me/playlists', { ...options, query });
  }

  /** T-ACC-07 `GET /me/feed` */
  feed(query, options = {}) {
    return this.get('/me/feed', { ...options, query });
  }
}

export class UsersApi extends Resource {
  /** T-USR-01 `GET /users/{username}` */
  profile(username, options) {
    return this.get(`/users/${seg(username)}`, options);
  }

  /** T-USR-02 `GET /users/{username}/playlists` */
  playlists(username, query, options = {}) {
    return this.get(`/users/${seg(username)}/playlists`, { ...options, query });
  }

  /** T-USR-03 `GET /users/{username}/favorites` */
  favorites(username, query, options = {}) {
    return this.get(`/users/${seg(username)}/favorites`, { ...options, query });
  }

  /** T-USR-04 `GET /users/{username}/followers` */
  followers(username, query, options = {}) {
    return this.get(`/users/${seg(username)}/followers`, { ...options, query });
  }

  /** T-USR-05 `GET /users/{username}/following` */
  following(username, query, options = {}) {
    return this.get(`/users/${seg(username)}/following`, { ...options, query });
  }
}

export class PlaylistsApi extends Resource {
  /** T-PL-01 `POST /playlists` */
  create(body, options) {
    return this.post('/playlists', body, options);
  }

  /** T-PL-02 `GET /playlists/{id}` */
  read(id, options) {
    return this.get(`/playlists/${seg(id)}`, options);
  }

  /** T-PL-03 `PATCH /playlists/{id}` */
  update(id, body, options) {
    return this.patch(`/playlists/${seg(id)}`, body, options);
  }

  /** T-PL-04 `DELETE /playlists/{id}` */
  remove(id, options) {
    return this.delete(`/playlists/${seg(id)}`, options);
  }

  /** T-PL-05 `GET /playlists/random` */
  random(query, options = {}) {
    return this.get('/playlists/random', { ...options, query });
  }

  /** T-PL-06 `GET /playlists/shared/{share_token}` */
  shared(shareToken, options) {
    return this.get(`/playlists/shared/${seg(shareToken)}`, options);
  }

  /** T-PL-07 `POST /playlists/{id}/share-token` */
  newShareToken(id, options) {
    return this.post(`/playlists/${seg(id)}/share-token`, undefined, options);
  }

  /** T-PL-08 `POST /playlists/{id}/copy` (no body unless given) */
  copy(id, body, options) {
    return this.post(`/playlists/${seg(id)}/copy`, body, options);
  }

  /** T-FOL-09 `GET /playlists/{id}/followers` */
  followers(id, query, options = {}) {
    return this.get(`/playlists/${seg(id)}/followers`, { ...options, query });
  }
}

export class PlaylistTracksApi extends Resource {
  /** T-PLT-01 `GET /playlists/{id}/tracks` */
  list(id, query, options = {}) {
    return this.get(`/playlists/${seg(id)}/tracks`, { ...options, query });
  }

  /** T-PLT-02 `GET /playlists/shared/{share_token}/tracks` */
  listShared(shareToken, query, options = {}) {
    return this.get(`/playlists/shared/${seg(shareToken)}/tracks`, { ...options, query });
  }

  /** T-PLT-03 `POST /playlists/{id}/tracks` */
  add(id, body, options) {
    return this.post(`/playlists/${seg(id)}/tracks`, body, options);
  }

  /** T-PLT-04 `POST /playlists/{id}/tracks/move` */
  move(id, body, options) {
    return this.post(`/playlists/${seg(id)}/tracks/move`, body, options);
  }

  /** T-PLT-05 `DELETE /playlists/{id}/tracks/{position}` */
  removeAt(id, position, options) {
    return this.delete(`/playlists/${seg(id)}/tracks/${seg(position)}`, options);
  }

  /** T-PLT-06 `DELETE /playlists/{id}/tracks?track_id=` (`trackId` undefined: no parameter) */
  removeTrack(id, trackId, options = {}) {
    return this.delete(`/playlists/${seg(id)}/tracks`, { ...options, query: { track_id: trackId } });
  }
}

export class CollaboratorsApi extends Resource {
  /** T-COL-01 `GET /playlists/{id}/collaborators` */
  list(id, options) {
    return this.get(`/playlists/${seg(id)}/collaborators`, options);
  }

  /** T-COL-02 `PUT /playlists/{id}/collaborators/{username}` */
  set(id, username, body, options) {
    return this.put(`/playlists/${seg(id)}/collaborators/${seg(username)}`, body, options);
  }

  /** T-COL-03 `DELETE /playlists/{id}/collaborators/{username}` */
  remove(id, username, options) {
    return this.delete(`/playlists/${seg(id)}/collaborators/${seg(username)}`, options);
  }
}

export class LibraryApi extends Resource {
  /** T-LIB-01 `GET /me/tracks` */
  tracks(query, options = {}) {
    return this.get('/me/tracks', { ...options, query });
  }

  /** T-LIB-02 `PUT /me/tracks/{track_id}` */
  like(trackId, options) {
    return this.put(`/me/tracks/${seg(trackId)}`, undefined, options);
  }

  /** T-LIB-03 `DELETE /me/tracks/{track_id}` */
  unlike(trackId, options) {
    return this.delete(`/me/tracks/${seg(trackId)}`, options);
  }

  /** T-LIB-04 `GET /me/tracks/contains?ids=` (`ids`: array, string, or undefined for no parameter) */
  contains(ids, options = {}) {
    const value = Array.isArray(ids) ? ids.join(',') : ids;
    return this.get('/me/tracks/contains', { ...options, query: { ids: value } });
  }

  /** T-LIB-05 `GET /me/albums` */
  albums(query, options = {}) {
    return this.get('/me/albums', { ...options, query });
  }

  /** T-LIB-06 `PUT /me/albums/{album_id}` */
  saveAlbum(albumId, options) {
    return this.put(`/me/albums/${seg(albumId)}`, undefined, options);
  }

  /** T-LIB-07 `DELETE /me/albums/{album_id}` */
  removeAlbum(albumId, options) {
    return this.delete(`/me/albums/${seg(albumId)}`, options);
  }
}

export class FollowsApi extends Resource {
  /** T-FOL-01 `PUT /me/following/playlists/{id}` (favorite; body `{ replaces }` optional) */
  favorite(id, body, options) {
    return this.put(`/me/following/playlists/${seg(id)}`, body, options);
  }

  /** T-FOL-02 `DELETE /me/following/playlists/{id}` (unfavorite) */
  unfavorite(id, options) {
    return this.delete(`/me/following/playlists/${seg(id)}`, options);
  }

  /** T-FOL-03 `PUT /me/following/artists/{slug}` */
  followArtist(slug, options) {
    return this.put(`/me/following/artists/${seg(slug)}`, undefined, options);
  }

  /** T-FOL-04 `DELETE /me/following/artists/{slug}` */
  unfollowArtist(slug, options) {
    return this.delete(`/me/following/artists/${seg(slug)}`, options);
  }

  /** T-FOL-05 `PUT /me/following/users/{username}` */
  followUser(username, options) {
    return this.put(`/me/following/users/${seg(username)}`, undefined, options);
  }

  /** T-FOL-06 `DELETE /me/following/users/{username}` */
  unfollowUser(username, options) {
    return this.delete(`/me/following/users/${seg(username)}`, options);
  }

  /** T-FOL-07 `GET /me/following/artists` */
  artists(query, options = {}) {
    return this.get('/me/following/artists', { ...options, query });
  }

  /** T-FOL-08 `GET /me/following/playlists` */
  playlists(query, options = {}) {
    return this.get('/me/following/playlists', { ...options, query });
  }
}

export class CatalogApi extends Resource {
  /** T-CAT-01 */ artists(query, options = {}) {
    return this.get('/artists', { ...options, query });
  }
  /** T-CAT-02 */ artist(slug, options) {
    return this.get(`/artists/${seg(slug)}`, options);
  }
  /** T-CAT-03 */ artistAlbums(slug, query, options = {}) {
    return this.get(`/artists/${seg(slug)}/albums`, { ...options, query });
  }
  /** T-CAT-04 */ members(slug, options) {
    return this.get(`/artists/${seg(slug)}/members`, options);
  }
  /** T-CAT-05 */ artistAlbum(slug, albumSlug, options) {
    return this.get(`/artists/${seg(slug)}/albums/${seg(albumSlug)}`, options);
  }
  /** T-CAT-06 */ album(id, options) {
    return this.get(`/albums/${seg(id)}`, options);
  }
  /** T-CAT-07 */ albumTracks(id, query, options = {}) {
    return this.get(`/albums/${seg(id)}/tracks`, { ...options, query });
  }
  /** T-CAT-08 `GET /tracks?q=` */ searchTracks(query, options = {}) {
    return this.get('/tracks', { ...options, query });
  }
  /** T-CAT-09 */ randomTracks(query, options = {}) {
    return this.get('/tracks/random', { ...options, query });
  }
  /** T-CAT-10 */ track(id, options) {
    return this.get(`/tracks/${seg(id)}`, options);
  }
  /** T-CAT-11 */ song(id, options) {
    return this.get(`/songs/${seg(id)}`, options);
  }
  /** T-CAT-12 */ recordings(id, options) {
    return this.get(`/songs/${seg(id)}/recordings`, options);
  }
  /** T-CAT-13 */ person(id, options) {
    return this.get(`/people/${seg(id)}`, options);
  }
  /** T-CAT-14 */ genres(options) {
    return this.get('/genres', options);
  }
  /** T-CAT-15 */ genreAlbums(id, query, options = {}) {
    return this.get(`/genres/${seg(id)}/albums`, { ...options, query });
  }
  /** T-CAT-16 */ label(slug, options) {
    return this.get(`/labels/${seg(slug)}`, options);
  }
  /** T-SRC-01 `GET /search?q=` */ search(query, options = {}) {
    return this.get('/search', { ...options, query });
  }
  /** T-REF-01 `GET /reference/{name}` */ reference(name, options) {
    return this.get(`/reference/${seg(name)}`, options);
  }
}

export class AdminApi extends Resource {
  /** T-ADM-01 */ createArtist(body, options) {
    return this.post('/admin/artists', body, options);
  }
  /** T-ADM-02 */ updateArtist(id, body, options) {
    return this.patch(`/admin/artists/${seg(id)}`, body, options);
  }
  /** T-ADM-03 */ createAlbum(body, options) {
    return this.post('/admin/albums', body, options);
  }
  /** T-ADM-04 */ addAlbumTracks(id, body, options) {
    return this.post(`/admin/albums/${seg(id)}/tracks`, body, options);
  }
  /** T-ADM-05 */ setAlbumGenres(id, body, options) {
    return this.put(`/admin/albums/${seg(id)}/genres`, body, options);
  }
  /** T-ADM-06 */ addCredits(id, body, options) {
    return this.post(`/admin/songs/${seg(id)}/credits`, body, options);
  }
  /** T-ADMU-01 */ setRole(username, body, options) {
    return this.put(`/admin/users/${seg(username)}/role`, body, options);
  }
  /** T-ADMU-02 */ setPassword(username, body, options) {
    return this.put(`/admin/users/${seg(username)}/password`, body, options);
  }
}
