/**
 * JSON Schema validation of response bodies (draft 2020-12, Ajv).
 *
 * `schemas/` holds one schema per response shape plus `common.json` with shared definitions. They
 * are the same files as in test-restapi-python and test-restapi-java. Each has an `$id` under
 * `https://runlist.test/schemas/`, so relative `$ref`s (`common.json#/$defs/id`) resolve offline.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';

const SCHEMA_DIR = new URL('./schemas/', import.meta.url);
const BASE_ID = 'https://runlist.test/schemas/';

/** @type {Ajv2020 | undefined} */
let ajv;

function registry() {
  if (ajv) return ajv;
  // allErrors: every violation, not only the first. Strict mode still refuses unknown keywords and
  // formats (a typo in a schema fails loudly); strictRequired and strictTypes are off because the
  // shared schemas (same files as the Python and Java suites) declare types through `$ref` and list
  // `required` keys without `properties`. allowUnionTypes: `"type": ["string", "null"]`.
  ajv = new Ajv2020({
    allErrors: true,
    strict: true,
    strictRequired: false,
    strictTypes: false,
    allowUnionTypes: true,
  });
  for (const file of names().map((n) => `${n}.json`)) {
    const schema = JSON.parse(readFileSync(new URL(file, SCHEMA_DIR), 'utf8'));
    if (schema.$id !== BASE_ID + file) {
      throw new Error(`${file}: $id must be ${BASE_ID + file}, is ${schema.$id}`);
    }
    ajv.addSchema(schema);
  }
  return ajv;
}

/** Every schema name (file name without `.json`). */
export function names() {
  return readdirSync(SCHEMA_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.slice(0, -5))
    .sort();
}

/**
 * Every violation of schema `name` by `instance`, as `$.path: message` lines.
 * @param {string} name e.g. `playlist-detail`
 * @param {unknown} instance
 * @returns {string[]}
 */
export function schemaErrors(name, instance) {
  const id = BASE_ID + name.replace(/\.json$/, '') + '.json';
  const validate = registry().getSchema(id);
  if (!validate) throw new Error(`Unknown schema ${name}. Known: ${names().join(', ')}`);
  if (validate(instance)) return [];
  return (validate.errors ?? []).map((e) => {
    const where = '$' + e.instancePath.replaceAll('/', '.');
    const extra = e.params && Object.keys(e.params).length ? ` ${JSON.stringify(e.params)}` : '';
    return `${where}: ${e.message}${extra}`;
  });
}

/** Compile every schema once (the framework self-tests call this: a broken schema fails fast). */
export function compileAll() {
  for (const name of names()) registry().getSchema(BASE_ID + name + '.json');
  return names().length;
}
