/**
 * The run data inside a test process: rebuilt once from `RUNLIST_RUN_DATA`, which the global
 * setup sets before the test processes start (node:test passes its environment on to them).
 */
import { RunData } from '../fixtures/run-data.js';

/** @type {RunData | undefined} */
let data;

export function runData() {
  if (!data) {
    const json = process.env.RUNLIST_RUN_DATA;
    if (!json) {
      throw new Error(
        'No run data: start the tests through the runner (npm test, make test, make one CASE=…), ' +
          'which creates the fixture users and playlists in its global setup.',
      );
    }
    data = RunData.fromJSON(JSON.parse(json));
  }
  return data;
}
