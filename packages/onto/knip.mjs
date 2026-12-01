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
