// @effect-diagnostics nodeBuiltinImport:off - exercise the generated Node entry point in a fresh process.
import { expect, it } from "vite-plus/test";
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { writeFakeCli } from "./fakeCli.ts";

it("sets the fixture environment before static imports from a different working directory", () => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "fake-cli-"));
  try {
    const directory = NodePath.join(root, "bin folder");
    const value = "fixture 'one'\nsecond line";
    writeFakeCli({
      name: "example",
      directory: NodePath.relative(process.cwd(), directory),
      source: 'import { initial } from "./initial.mjs"; process.stdout.write(initial);',
      env: { FIXTURE_MODE: value },
    });
    NodeFS.writeFileSync(
      NodePath.join(directory, "initial.mjs"),
      "export const initial = process.env.FIXTURE_MODE;",
    );
    const result = NodeChildProcess.execFileSync(
      process.execPath,
      [NodePath.join(directory, "example-stub.mjs")],
      {
        cwd: root,
        env: { FIXTURE_MODE: "inherited" },
        encoding: "utf8",
      },
    );
    expect(result).toBe(value);
  } finally {
    NodeFS.rmSync(root, { recursive: true, force: true });
  }
});
