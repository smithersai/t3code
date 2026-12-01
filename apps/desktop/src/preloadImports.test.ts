// @effect-diagnostics nodeBuiltinImport:off - The test reads the preload sources from disk.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

import * as FastCheck from "fast-check";
import { describe, expect, it } from "vite-plus/test";

// A sandboxed preload can require only `electron`: anything else must be bundled into it
// (see the preload entries in vite.config.ts). This walks every module each preload reaches
// and refuses a runtime dependency the bundle would leave as an external `require`.
// A `.vibe` module needs the Effect runtime when it uses Effect syntax or an Effect global,
// which compile to `require("effect/…")`, so a reachable `.vibe` file must use neither.

const SOURCE = NodePath.dirname(NodeURL.fileURLToPath(import.meta.url));

const PRELOADS: Record<string, ReadonlyArray<string>> = {
  "preload.ts": ["@clerk/electron"],
  "preview-pick-preload.ts": ["react-grab"],
  "preview-pip-preload.ts": [],
  "mac-permission-preload.ts": [],
};

const EFFECT_GLOBALS = [
  "Effect",
  "Schema",
  "Option",
  "Layer",
  "Stream",
  "Console",
  "Config",
  "Duration",
  "Schedule",
  "Data",
  "Exit",
  "Cause",
  "Context",
  "Match",
  "Result",
  "Queue",
  "Ref",
  "Fiber",
  "Clock",
  "Random",
];
const EFFECT_GLOBAL = new RegExp(`(?<![\\w.$])(?:${EFFECT_GLOBALS.join("|")})\\.[A-Za-z]`);
const EFFECT_SYNTAX =
  /(?:^|[\s(=,:])effect\s*(?:function\b|\{|\(|[A-Za-z_$][\w$]*\s*\()|^\s*(?:export\s+)?(?:error|schema|service|data)\s+[A-Z]/m;

function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

/** Value imports and re-exports; `import type` and `export type` are erased. */
function valueSpecifiers(text: string): ReadonlyArray<string> {
  const specifiers: Array<string> = [];
  // `import "x"`, `import X from`, `import X, { a } from`, `import { a } from`, `import * as X from`,
  // `export { a } from`, `export * from`, `export * as X from`; the clause never spans a statement.
  const pattern =
    /(?:^|\n)[ \t]*(?:import|export)\s+(type\s+)?(?:(?:(?:[\w$]+\s*,\s*)?(?:\{[^}]*\}|\*(?:\s+as\s+[\w$]+)?)|[\w$]+)\s*from\s*)?["']([^"']+)["']/g;
  for (const match of text.matchAll(pattern)) {
    if (match[1] === undefined) specifiers.push(match[2]!);
  }
  for (const match of text.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g)) {
    specifiers.push(match[1]!);
  }
  return specifiers;
}

function resolveRelative(from: string, specifier: string): string {
  const target = NodePath.resolve(NodePath.dirname(from), specifier);
  for (const candidate of [target, `${target}.ts`, `${target}.vibe`]) {
    if (NodeFS.existsSync(candidate) && NodeFS.statSync(candidate).isFile()) return candidate;
  }
  return target;
}

function packageName(specifier: string): string {
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0]!;
}

/** Every runtime dependency a preload's reachable modules have that its bundle cannot carry. */
export function preloadRuntimeProblems(
  root: string,
  entry: string,
  bundled: ReadonlyArray<string>,
): ReadonlyArray<string> {
  const problems: Array<string> = [];
  const seen = new Set<string>();
  const queue = [NodePath.join(root, entry)];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const relative = NodePath.relative(root, file);
    if (!NodeFS.existsSync(file)) {
      problems.push(`${relative}: not found`);
      continue;
    }
    const text = stripComments(NodeFS.readFileSync(file, "utf8"));
    if (file.endsWith(".vibe")) {
      if (EFFECT_GLOBAL.test(text)) problems.push(`${relative}: uses an Effect global`);
      if (EFFECT_SYNTAX.test(text)) problems.push(`${relative}: uses Effect syntax`);
    }
    for (const specifier of valueSpecifiers(text)) {
      if (specifier.startsWith(".")) {
        queue.push(resolveRelative(file, specifier));
        continue;
      }
      const name = packageName(specifier);
      if (name === "electron" || bundled.includes(name)) continue;
      problems.push(`${relative}: requires ${specifier} at runtime`);
    }
  }
  return problems;
}

describe("sandboxed preloads", () => {
  for (const [entry, bundled] of Object.entries(PRELOADS)) {
    it(`${entry} reaches no module that needs a runtime dependency`, () => {
      expect(preloadRuntimeProblems(SOURCE, entry, bundled)).toEqual([]);
    });
  }
});

// The class of input that broke: a module the preload reaches, at any depth, through `.ts`
// or `.vibe` files, that needs a runtime dependency. Plain code, comments that name Effect
// and type-only imports must not be flagged; a fault in an unreachable module must not be.
const CLEAN = [
  'export const channel = "desktop:ping"',
  "export function add(a: number, b: number) { return a + b }",
  "// Effect.succeed and Schema.decode are named here only in a comment",
  "/* effect function load() {} */",
  'import type { Thing } from "@t3tools/contracts"',
  "export type Thing = { readonly id: string }",
  "export class Store { read() { return null } }",
  'const parsed = JSON.parse("{}")',
];
const FAULTS = [
  { vibeOnly: true, line: "export const decode = Schema.decodeUnknownOption(Schema.String)" },
  { vibeOnly: true, line: "export const none = Option.none()" },
  { vibeOnly: true, line: "export effect function load() { return 1 }" },
  { vibeOnly: true, line: "export error NotFound { id: string }" },
  { vibeOnly: false, line: 'import * as Schema from "effect/Schema"' },
  { vibeOnly: false, line: 'import { thing } from "some-package"' },
  { vibeOnly: false, line: 'export { thing } from "some-package/sub"' },
];

const graph = FastCheck.integer({ min: 1, max: 6 }).chain((size) =>
  FastCheck.record({
    extensions: FastCheck.array(FastCheck.constantFrom(".ts", ".vibe"), {
      minLength: size,
      maxLength: size,
    }),
    // Module i imports module i + 1 when linked; the entry imports module 0.
    linked: FastCheck.array(FastCheck.boolean(), { minLength: size, maxLength: size }),
    bodies: FastCheck.array(FastCheck.subarray(CLEAN), { minLength: size, maxLength: size }),
    fault: FastCheck.option(
      FastCheck.record({
        module: FastCheck.integer({ min: 0, max: size - 1 }),
        kind: FastCheck.integer({ min: 0, max: FAULTS.length - 1 }),
      }),
    ),
  }),
);

describe("the preload walker", () => {
  it("flags a runtime dependency exactly when the preload reaches it", () => {
    FastCheck.assert(
      FastCheck.property(graph, ({ extensions, linked, bodies, fault }) => {
        const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "preload-walk-"));
        try {
          const name = (index: number) => `m${index}${extensions[index]}`;
          NodeFS.writeFileSync(NodePath.join(root, "entry.ts"), `import "./${name(0)}";\n`);
          let reachable = 0;
          while (reachable + 1 < extensions.length && linked[reachable]) reachable += 1;
          let planted = false;
          extensions.forEach((extension, index) => {
            const lines = [...bodies[index]!];
            const chosen = fault === null ? undefined : FAULTS[fault.kind]!;
            if (fault !== null && fault.module === index) {
              lines.push(chosen!.line);
              planted = index <= reachable && (extension === ".vibe" || chosen!.vibeOnly === false);
            }
            if (index + 1 < extensions.length && linked[index]) {
              lines.push(`import { x${index} } from "./${name(index + 1)}";`);
            }
            NodeFS.writeFileSync(NodePath.join(root, name(index)), `${lines.join("\n")}\n`);
          });
          const problems = preloadRuntimeProblems(root, "entry.ts", []);
          expect(problems.length > 0).toBe(planted);
        } finally {
          NodeFS.rmSync(root, { recursive: true, force: true });
        }
      }),
      { seed: 20261201, numRuns: 300 },
    );
  });
});
