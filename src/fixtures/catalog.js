/**
 * Catalog rows the tests use, resolved once per run by stable keys (§4.4): IDs change with the
 * seed, slugs don't. The Beatles, Pink Floyd, José José and Daft Punk are hand-written in the seed.
 */
import { Session } from '../api/session.js';
import { SetupError, require } from './test-user.js';

export class Catalog {
  band = 'the-beatles';
  band2 = 'pink-floyd';
  solo = 'jose-jose';
  albumSlug = 'abbey-road';

  /** @param {object} init */
  constructor({ albumId, labelSlug, tracks, songId, personId, genreId, otherGenreId, many }) {
    Object.assign(this, { albumId, labelSlug, tracks, songId, personId, genreId, otherGenreId, many });
  }

  static async resolve(session = new Session()) {
    const { catalog } = session.api;
    const probe = new Catalog({});
    const album = require(await catalog.artistAlbum(probe.band, probe.albumSlug), 200).json;
    const albumTracks = require(await catalog.albumTracks(album.album_id), 200).json.items;
    const members = require(await catalog.members(probe.band), 200).json.items;
    const person = members.find((m) => m.name === 'George Harrison');
    if (!person) throw new SetupError(`George Harrison isn't a member of ${probe.band}`);
    const many = new Set();
    for (let i = 0; many.size < 21 && i < 10; i++) {
      for (const item of require(await catalog.randomTracks({ limit: 25 }), 200).json.items) many.add(item.track_id);
    }
    const genres = require(await catalog.genres(), 200).json;
    const rock = findGenre(genres, 'Rock');
    if (!rock) throw new SetupError('Genre Rock not found');
    return new Catalog({
      albumId: album.album_id,
      labelSlug: album.label.slug,
      tracks: albumTracks.slice(0, 5).map((t) => t.track_id),
      songId: albumTracks[1].song_id,
      personId: person.person_id,
      genreId: rock,
      otherGenreId: genres.find((g) => g.genre_id !== rock).genre_id,
      many: [...many].slice(0, 21),
    });
  }

  /** `{t1}` Come Together, `{t2}` Something, `{t3}`…`{t5}`: Abbey Road's first five tracks. */
  get t1() {
    return this.tracks[0];
  }
  get t2() {
    return this.tracks[1];
  }
  get t3() {
    return this.tracks[2];
  }
  get t4() {
    return this.tracks[3];
  }
  get t5() {
    return this.tracks[4];
  }

  /** `[{t1}, {t2}, {t3}]`: the content of every fixture playlist. */
  get t123() {
    return this.tracks.slice(0, 3);
  }

  /** `{t_many}`: 21 distinct track IDs, one more than a playlist may hold. */
  get tMany() {
    return [...this.many];
  }

  toJSON() {
    const { albumId, labelSlug, tracks, songId, personId, genreId, otherGenreId, many } = this;
    return { albumId, labelSlug, tracks, songId, personId, genreId, otherGenreId, many };
  }
}

function findGenre(nodes, name) {
  for (const node of nodes) {
    if (node.name === name) return node.genre_id;
    const found = findGenre(node.children ?? [], name);
    if (found) return found;
  }
  return undefined;
}
