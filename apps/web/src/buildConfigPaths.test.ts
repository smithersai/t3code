// Every source file the web app's build configuration names by path exists. Moving a
// module from .ts to .vibe renames it; a path left behind in vite.config.ts or vite/
// breaks dependency optimization (the browser test project) and the warmup silently.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import * as fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";

const webRoot = NodePath.resolve(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)), "..");
const configFiles = [
  "vite.config.ts",
  ...NodeFS.readdirSync(NodePath.join(webRoot, "vite")).map((name) => `vite/${name}`),
];

/** The quoted relative paths to source files under src/ or test/ that a config file names. */
function namedSourcePaths(text: string): ReadonlyArray<string> {
  const pattern = /["'`](\.\/)?((?:src|test)\/[^"'`$*{}]+\.(?:ts|tsx|vibe|vibex))["'`]/g;
  return [...text.matchAll(pattern)].map((match) => match[2]!);
}

describe("the web build configuration", () => {
  it("names only source files that exist", () => {
    const missing = configFiles.flatMap((file) =>
      namedSourcePaths(NodeFS.readFileSync(NodePath.join(webRoot, file), "utf8"))
        .filter((path) => !NodeFS.existsSync(NodePath.join(webRoot, path)))
        .map((path) => `${file}: ${path}`),
    );
    expect(missing).toEqual([]);
  });

  it("finds a renamed module's path in any quoting the config uses (property)", () => {
    const segment = fc.stringMatching(/^[A-Za-z][A-Za-z0-9.-]{0,12}$/);
    fc.assert(
      fc.property(
        fc.constantFrom("src", "test"),
        fc.array(segment, { minLength: 1, maxLength: 4 }),
        fc.constantFrom("ts", "tsx", "vibe", "vibex"),
        fc.constantFrom('"', "'", "`"),
        fc.boolean(),
        (root, parts, extension, quote, dotted) => {
          const path = `${root}/${parts.join("/")}.${extension}`;
          const text = `const entry = ${quote}${dotted ? "./" : ""}${path}${quote};`;
          return namedSourcePaths(text).includes(path);
        },
      ),
      { seed: 20261201, numRuns: 300 },
    );
  });
});
