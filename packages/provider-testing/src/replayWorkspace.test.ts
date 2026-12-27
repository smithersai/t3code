// @effect-diagnostics nodeBuiltinImport:off - verify the temporary repository on disk after acquisition and release.
import { afterEach, vi } from "vite-plus/test";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { checkpointWorkspace, makeCheckpointWorkspace } from "./replayWorkspace.ts";

function temporaryRoot() {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "replay-test-"));
  vi.stubEnv("TMPDIR", root);
  vi.stubEnv("TMP", root);
  vi.stubEnv("TEMP", root);
  return root;
}

afterEach(() => {
  vi.unstubAllEnvs();
});

it.live("keeps fixture commits inside the temporary repository even in a Git hook", () =>
  Effect.gen(function* () {
    const root = temporaryRoot();
    try {
      const other = NodePath.join(root, "outer.git");
      vi.stubEnv("GIT_DIR", other);
      const cwd = yield* Effect.scoped(
        Effect.gen(function* () {
          const dir = yield* checkpointWorkspace("hook", { "notes/one.txt": "one" });
          expect(NodeFS.existsSync(NodePath.join(dir, ".git", "HEAD"))).toBe(true);
          expect(NodeFS.existsSync(other)).toBe(false);
          return dir;
        }),
      );
      expect(NodeFS.existsSync(cwd)).toBe(false);
    } finally {
      NodeFS.rmSync(root, { recursive: true, force: true });
    }
  }),
);

it.live("removes incomplete workspaces when either acquisition API fails", () =>
  Effect.gen(function* () {
    const root = temporaryRoot();
    try {
      const invalid = { "README.md/child": "not a directory" };
      yield* Effect.promise(() =>
        expect(makeCheckpointWorkspace("promise", invalid)).rejects.toThrow(),
      );
      expect(yield* Effect.isFailure(Effect.scoped(checkpointWorkspace("scoped", invalid)))).toBe(
        true,
      );
      expect(
        NodeFS.readdirSync(root).filter((name) => name.startsWith("t3-orchestrator-v2-")),
      ).toEqual([]);
    } finally {
      NodeFS.rmSync(root, { recursive: true, force: true });
    }
  }),
);
