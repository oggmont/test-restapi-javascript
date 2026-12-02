/**
 * A playlist the suite created. `String(ref)` is its ID, so it fits in paths and messages.
 */
import { require } from './test-user.js';

export class PlaylistRef {
  /**
   * @param {object} init
   * @param {number} init.id
   * @param {string} init.name
   * @param {import('./test-user.js').TestUser} init.owner
   * @param {string} [init.shareToken]
   */
  constructor({ id, name, owner, shareToken }) {
    this.id = id;
    this.name = name;
    this.owner = owner;
    this.shareToken = shareToken;
  }

  /** The current ETag, read as the owner each time. Versions are opaque: never computed (§3 rule 6). */
  async etag() {
    return require(await this.owner.api.playlists.read(this.id), 200).etag;
  }

  /** `W/"<version>"`: a weak tag, refused with `412` (PL-25, P3). */
  async weakEtag() {
    return `W/${await this.etag()}`;
  }

  /** The track IDs in order, read as the owner. */
  async trackIds() {
    const items = require(await this.owner.api.tracks.list(this.id, { limit: 100 }), 200).json.items;
    return items.map((i) => i.track.track_id);
  }

  toJSON() {
    return { id: this.id, name: this.name, owner: this.owner.username, shareToken: this.shareToken };
  }

  toString() {
    return String(this.id);
  }
}
