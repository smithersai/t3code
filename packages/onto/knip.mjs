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
 * The `.onto` sources of each workspace, as knip entries relative to it. Other
 * modules import an ontology as `./x.onto.vibe`, which is generated and ignored
 * by git, so knip does not follow that import to the source: the source is
 * named as an entry instead.
 *
 * @param {string} root The repository root.
 * @param {ReadonlyArray<string>} parents Directories whose children are workspaces, such as `apps`.
 * @returns {Record<string, Array<string>>} Entries by workspace directory, such as `apps/web`.
 */
export function ontoEntries(root, parents) {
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
}
