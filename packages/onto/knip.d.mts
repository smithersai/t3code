/**
 * The knip compiler for `.onto`: the text of the lowered file, read as Vibe.
 * Importing this module lowers every source first.
 *
 * @throws {Error} When the Vibe compiler cannot read the lowered file.
 */
export default function onto(source: string, path: string): string;

/**
 * The `.onto` sources of each workspace under the parent directories, as knip
 * entries relative to the workspace: `{ "apps/web": ["src/ontology/web.onto"] }`.
 */
export function ontoEntries(
  root: string,
  parents: ReadonlyArray<string>,
): Record<string, Array<string>>;
