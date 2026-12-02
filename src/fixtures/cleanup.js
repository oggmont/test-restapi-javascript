/**
 * A stack of undo actions, run newest first (a playlist goes before the user who owns it). Best
 * effort: a failure is reported as a warning, never thrown, so cleanup can't fail a test that passed
 * or hide why it failed.
 */
export class Cleanup {
  /** @type {{ what: string, action: () => unknown }[]} */
  #undo = [];
  /** Warnings of the last {@link run}. */
  warnings = [];

  /**
   * @param {string} what  for the warning: "delete playlist 42"
   * @param {() => unknown} action  returns false (or throws) when it couldn't undo
   */
  defer(what, action) {
    this.#undo.push({ what, action });
  }

  get size() {
    return this.#undo.length;
  }

  async run() {
    this.warnings = [];
    while (this.#undo.length) {
      const { what, action } = this.#undo.pop();
      try {
        if ((await action()) === false) this.warnings.push(`couldn't ${what}`);
      } catch (e) {
        this.warnings.push(`couldn't ${what}: ${e.message}`);
      }
    }
    for (const warning of this.warnings) process.emitWarning(`Cleanup: ${warning}`, 'RunlistCleanupWarning');
    return this.warnings;
  }
}
