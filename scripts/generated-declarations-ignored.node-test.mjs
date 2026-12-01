import * as NodeAssert from "node:assert/strict";
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeTest from "node:test";
import * as NodeURL from "node:url";
import fc from "fast-check";

// The declarations build writes `X.d.ts` beside every `X.vibe`. Those files are
// generated and must never be committed; hand-written declarations stay tracked.
const repoRoot = NodePath.resolve(NodeURL.fileURLToPath(new URL("./", import.meta.url)), "..");
const roots = ["apps", "packages", "infra", "evals", "scripts", "oxlint-plugin-t3code"];

const handWritten = [
  "apps/marketing/src/env.d.ts",
  "apps/mobile/assets.d.ts",
  "apps/mobile/src/components/ui/AppSymbol.tabler.d.ts",
  "apps/mobile/src/types/mobile-device-stream.d.ts",
  "apps/mobile/src/types/mobile-preview-stream.d.ts",
  "apps/mobile/src/types/mobile-third-party-licenses.d.ts",
  "apps/mobile/uniwind-types.d.ts",
  "apps/web/src/vite-env.d.ts",
  "infra/task-cache/types/upstream.d.ts",
];

const ignored = (paths) => {
  const result = NodeChildProcess.spawnSync(
    "git",
    ["check-ignore", "--no-index", "--stdin", "-z"],
    { cwd: repoRoot, input: paths.join("\0"), encoding: "utf8" },
  );
  NodeAssert.ok(result.status === 0 || result.status === 1, result.stderr);
  return new Set(result.stdout.split("\0").filter((path) => path.length > 0));
};

NodeTest.test("a declaration beside a Vibe module is ignored wherever it is written", () => {
  const segment = fc.stringMatching(/^[A-Za-z][A-Za-z0-9_-]{0,11}$/);
  fc.assert(
    fc.property(
      fc.constantFrom(...roots),
      fc.array(segment, { minLength: 0, maxLength: 4 }),
      segment,
      (root, directories, name) => {
        const path = [root, ...directories, `${name}.d.ts`].join("/");
        if (handWritten.includes(path)) return;
        NodeAssert.ok(ignored([path]).has(path), `${path} is not ignored`);
      },
    ),
    { seed: 20261201, numRuns: 300 },
  );
});

NodeTest.test("hand-written declarations stay tracked", () => {
  const hits = ignored(handWritten);
  NodeAssert.deepEqual([...hits], []);
});

NodeTest.test("every declaration on disk with a Vibe module beside it is ignored", () => {
  const found = [];
  const walk = (directory) => {
    for (const entry of NodeFS.readdirSync(directory, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      const path = NodePath.join(directory, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith(".d.ts")) {
        const base = path.slice(0, -".d.ts".length);
        if (NodeFS.existsSync(`${base}.vibe`) || NodeFS.existsSync(`${base}.vibex`)) {
          found.push(NodePath.relative(repoRoot, path));
        }
      }
    }
  };
  for (const root of roots) {
    if (NodeFS.existsSync(NodePath.join(repoRoot, root))) walk(NodePath.join(repoRoot, root));
  }
  const hits = ignored(found);
  NodeAssert.deepEqual(
    found.filter((path) => !hits.has(path)),
    [],
  );
});
