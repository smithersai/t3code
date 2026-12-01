// A .vibe file whose body sits in a module block re-exports the block's members. Written as
// `export * from throwing`, the compiler emits `export * from "./x.vibe.throwing.js"`, and the
// browser project's spy automocker (`vi.mock(import(...), { spy: true })`) refuses the module:
// "automocking files with `export *` is not supported", so every test importing it fails to
// load ("Failed to fetch dynamically imported module"). Name the members instead.
// A block that imports its own file makes a cycle through the facade: a test that mocks the file
// with a factory awaiting original() then waits on itself and the browser session hangs. Move
// what the block needs to a sibling file instead.
import * as fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";

// Every source under src/, as written (the raw query skips the Vibe transform), keyed "./path".
const sources = import.meta.glob<string>(["./**/*.{vibe,vibex,ts,tsx}", "!./**/*.d.ts"], {
  query: "?raw",
  import: "default",
  eager: true,
});
const files = Object.keys(sources);

/** The module blocks a source re-exports with `export *` (a bare name, not a string). */
function starReexportedBlocks(text: string): ReadonlyArray<string> {
  const pattern = /^[ \t]*export[ \t]+\*[ \t]+from[ \t]+([A-Za-z_$][\w$]*)[ \t]*;?[ \t]*$/gm;
  return [...text.matchAll(pattern)].map((match) => match[1]!);
}

/** Whether a source holds any `export *` (from a block or a file). */
function hasStarReexport(text: string): boolean {
  return /^[ \t]*export[ \t]+\*[ \t]+(?:as[ \t]+[\w$]+[ \t]+)?from\b/m.test(text);
}

/** The relative specifiers browser tests spy-mock: `vi.mock(import("x"), { spy: true })`. */
function spyMockedSpecifiers(text: string): ReadonlyArray<string> {
  const pattern = /vi\.mock\(\s*import\(\s*["']([^"']+)["']\s*\)\s*,\s*\{\s*spy:\s*true\s*\}/g;
  return [...text.matchAll(pattern)].map((match) => match[1]!);
}

/** The source a relative specifier names from `from`, both "./path" keys of `sources`. */
function resolveSource(
  from: string,
  specifier: string,
  exists: (path: string) => boolean = (path) => sources[path] !== undefined,
): string | undefined {
  if (!specifier.startsWith(".")) return undefined;
  const parts = from.split("/").slice(0, -1);
  for (const segment of specifier.split("/")) {
    if (segment === "..") parts.pop();
    else if (segment !== ".") parts.push(segment);
  }
  const base = parts.join("/");
  return [".vibe", ".vibex", ".ts", ".tsx", ""].map((extension) => base + extension).find(exists);
}

/** The relative specifiers each top-level `module name { … }` block of a source imports. */
function blockImports(text: string): ReadonlyArray<string> {
  const blocks = [...text.matchAll(/^module[ \t]+[\w$]+[ \t]*\{\n([\s\S]*?)^\}/gm)];
  return blocks.flatMap((block) =>
    [...block[1]!.matchAll(/\bfrom[ \t]+["'](\.[^"']*)["']/g)].map((match) => match[1]!),
  );
}

describe("module block re-exports", () => {
  it("no web source re-exports a module block with export *", () => {
    const offenders = files
      .filter((file) => /\.vibex?$/.test(file))
      .flatMap((file) =>
        starReexportedBlocks(sources[file]!).map((block) => `${file}: export * from ${block}`),
      );
    expect(offenders).toEqual([]);
  });

  it("no module a browser test spy-mocks holds an export *", () => {
    const mocked = files
      .filter((file) => file.includes(".browser.test."))
      .flatMap((test) =>
        spyMockedSpecifiers(sources[test]!).map((specifier) => ({
          test,
          specifier,
          target: resolveSource(test, specifier),
        })),
      );
    expect(mocked.map(({ target }) => target)).toContain("./hooks/useHandleNewThread.vibe");
    const offenders = mocked
      .filter(({ target }) => target !== undefined && hasStarReexport(sources[target]!))
      .map(({ test, specifier }) => `${test} spy-mocks ${specifier}`);
    expect(offenders).toEqual([]);
  });

  it("no module block imports the file that declares it", () => {
    const offenders = files
      .filter((file) => /\.vibex?$/.test(file))
      .flatMap((file) =>
        blockImports(sources[file]!)
          .filter((specifier) => resolveSource(file, specifier) === file)
          .map((specifier) => `${file}: a block imports ${specifier}`),
      );
    expect(offenders).toEqual([]);
  });

  it("finds a block's import of its own file in every spelling, and no other import (property)", () => {
    const segment = fc.stringMatching(/^[a-z][A-Za-z0-9]{0,8}$/);
    fc.assert(
      fc.property(
        fc.array(segment, { minLength: 1, maxLength: 3 }),
        segment,
        segment,
        fc.constantFrom(".vibe", ""),
        fc.constantFrom('"', "'"),
        fc.boolean(),
        (directories, name, other, extension, quote, viaParent) => {
          fc.pre(name !== other);
          const file = `./${[...directories, name].join("/")}.vibe`;
          const known = new Set([file, `./${[...directories, other].join("/")}.vibe`]);
          const exists = (path: string) => known.has(path);
          const own = viaParent
            ? `../${directories.at(-1)}/${name}${extension}`
            : `./${name}${extension}`;
          const text = [
            "module throwing {",
            `  import { a } from ${quote}${own}${quote}`,
            `  import { b } from ${quote}./${other}${extension}${quote}`,
            "}",
            `import { c } from ${quote}./${name}.vibe${quote}`,
          ].join("\n");
          const imports = blockImports(text);
          return (
            imports.length === 2 &&
            imports.filter((specifier) => resolveSource(file, specifier, exists) === file)
              .length === 1
          );
        },
      ),
      { seed: 20261201, numRuns: 300 },
    );
  });

  it("finds a block's star re-export in any spacing, and never a named or string one (property)", () => {
    const name = fc.stringMatching(/^[A-Za-z_][A-Za-z0-9_]{0,10}$/);
    const space = fc.stringMatching(/^[ \t]{1,3}$/);
    fc.assert(
      fc.property(
        name,
        space,
        space,
        space,
        fc.constantFrom("", "  "),
        fc.constantFrom("", ";"),
        (block, a, b, c, indent, semicolon) => {
          const star = `${indent}export${a}*${b}from${c}${block}${semicolon}`;
          const named = `${indent}export { member } from ${block}`;
          const file = `${indent}export * from "./${block}.vibe"`;
          const text = ["const x = 1", star, named, file].join("\n");
          return (
            starReexportedBlocks(text).join() === block &&
            starReexportedBlocks([named, file].join("\n")).length === 0 &&
            hasStarReexport(file) &&
            !hasStarReexport(named)
          );
        },
      ),
      { seed: 20261201, numRuns: 300 },
    );
  });
});
