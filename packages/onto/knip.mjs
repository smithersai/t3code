// onto for knip. A `.onto` file is read as the Vibe it lowers to, so knip sees
// what the ontology imports and exports; importing this module lowers every
// source first, so the `x.onto.vibe` that other files import exists.
import * as NodeFS from "node:fs";
import vibelang from "vibelang/knip";
import { compileOntoSync } from "./sync.mjs";

compileOntoSync();

/**
 * The knip compiler for `.onto`: the text of the lowered file, read as Vibe.
 *
 * @param {string} _source
 * @param {string} path
 */
export default function onto(_source, path) {
  const lowered = `${path}.vibe`;
  return NodeFS.existsSync(lowered) ? vibelang(NodeFS.readFileSync(lowered, "utf8"), lowered) : "";
}

/**
 * Knip entries for each workspace's `.onto` sources, by workspace directory. knip does not
 * follow an import of the generated, git-ignored `./x.onto.vibe` to its source.
 * @type {(root: string, parents: ReadonlyArray<string>) => Record<string, Array<string>>}
 */
export const ontoEntries = (root, parents) => {
  /** @type {Record<string, Array<string>>} */
  const entries = {};
  for (const parent of parents) {
    const found = NodeFS.globSync(`${parent}/*/src/**/*.onto`, {
      cwd: root,
      exclude: (name) => name === "node_modules" || name.startsWith("."),
    });
    for (const file of found.map((name) => name.split("\\").join("/")).sort()) {
      const [, workspace] = /^([^/]+\/[^/]+)\/(.+)$/.exec(file) ?? [];
      if (workspace === undefined) continue;
      (entries[workspace] ??= []).push(file.slice(workspace.length + 1));
    }
  }
  return entries;
};
