import * as NodeAssert from "node:assert/strict";
import * as NodeTest from "node:test";
import fc from "fast-check";

import { nativeOverrides } from "../.vibelang/eslint-overrides.mjs";
import config from "../vite.config.ts";

const rule = { "t3code/no-raw-resize-observer": "error" };

NodeTest.test("an override's excludeFiles reach the .vibe files ESLint lints", () => {
  fc.assert(
    fc.property(fc.stringMatching(/^[a-z]{1,8}(\/[a-z]{1,8}){0,2}$/), (path) => {
      const [native] = nativeOverrides([
        { files: ["apps/**"], excludeFiles: [`apps/${path}.ts`], rules: rule },
      ]);
      NodeAssert.ok(native.ignores?.includes(`apps/${path}.vibe`), JSON.stringify(native));
    }),
    { seed: 20261201, numRuns: 300 },
  );
});

NodeTest.test("every exclusion in the repository's lint policy reaches ESLint", () => {
  const overrides = (config.lint.overrides ?? []).filter((override) =>
    Object.keys(override.rules ?? {}).some((name) => name.startsWith("t3code/")),
  );
  const natives = nativeOverrides(overrides);
  NodeAssert.equal(natives.length, overrides.length);
  overrides.forEach((override, index) => {
    for (const excluded of override.excludeFiles ?? []) {
      NodeAssert.ok(natives[index].ignores?.includes(excluded), excluded);
    }
  });
});
