import * as NodeProcess from "node:process";
import { expect, it } from "@effect/vitest";
import { SourceControlHost } from "@t3tools/source-control-core/server/SourceControlHost";
import * as Effect from "effect/Effect";
import { layerWithRealGit } from "./TestSourceControlHost.ts";

const command = {
  operation: "test.output",
  command: NodeProcess.execPath,
  cwd: import.meta.dirname,
};

// Index by byte budget. A missing entry means the entire string fits.
const longer = { text: "A💡", shortPrefixes: ["", "A", "A\uFFFD", "A\uFFFD", "A\uFFFD"] };
const shorter = { text: "é!", shortPrefixes: ["", "\uFFFD", "é"] };

it.layer(layerWithRealGit())("TestSourceControlHost.process.run", (it) => {
  it.effect.each([
    { out: longer, err: shorter },
    { out: shorter, err: longer },
  ])(
    "caps stdout ($out.text) and stderr ($err.text) independently and streams all stdout",
    ({ out, err }) =>
      Effect.gen(function* () {
        const { process } = yield* SourceControlHost;
        const args = [
          "-e",
          "process.stdout.write(process.argv[1]); process.stderr.write(process.argv[2])",
          out.text,
          err.text,
        ];
        for (let maxOutputBytes = 0; maxOutputBytes <= 6; maxOutputBytes++) {
          for (const appendTruncationMarker of [false, true]) {
            const chunks: Uint8Array[] = [];
            const result = yield* process.run({
              ...command,
              args,
              maxOutputBytes,
              appendTruncationMarker,
              onStdoutChunk: (chunk) => chunks.push(chunk),
            });
            const marker = appendTruncationMarker ? "\n\n[truncated]" : "";
            const stdout = out.shortPrefixes[maxOutputBytes];
            const stderr = err.shortPrefixes[maxOutputBytes];
            const label = JSON.stringify({ maxOutputBytes, appendTruncationMarker });
            expect(result, label).toEqual({
              exitCode: 0,
              stdout: stdout === undefined ? out.text : stdout + marker,
              stderr: stderr === undefined ? err.text : stderr + marker,
              stdoutTruncated: stdout !== undefined,
              stderrTruncated: stderr !== undefined,
            });
            expect(Buffer.concat(chunks), label).toEqual(Buffer.from(out.text));
          }
        }
      }),
  );

  it.effect("streams binary stdout at a zero cap without marking empty stderr as truncated", () =>
    Effect.gen(function* () {
      const { process } = yield* SourceControlHost;
      const chunks: Uint8Array[] = [];
      const output = yield* process.run({
        ...command,
        args: ["-e", "process.stdout.write(Buffer.from([0, 255, 128]))"],
        maxOutputBytes: 0,
        appendTruncationMarker: true,
        onStdoutChunk: (chunk) => chunks.push(chunk),
      });
      expect(Buffer.concat(chunks)).toEqual(Buffer.from([0, 255, 128]));
      expect(output).toEqual({
        exitCode: 0,
        stdout: "\n\n[truncated]",
        stderr: "",
        stdoutTruncated: true,
        stderrTruncated: false,
      });
    }),
  );

  it.effect("drains both pipes and defaults to one million bytes per stream", () =>
    Effect.gen(function* () {
      const { process } = yield* SourceControlHost;
      let bytesSeen = 0;
      const output = yield* process.run({
        ...command,
        args: [
          "-e",
          "process.stdout.write('α'.repeat(500000) + '!'); process.stderr.write('x'.repeat(1000000))",
        ],
        onStdoutChunk: (chunk) => {
          bytesSeen += chunk.byteLength;
        },
      });
      expect(bytesSeen).toBe(1_000_001);
      expect(output.stdoutTruncated).toBe(true);
      expect(output.stdout).toHaveLength(500_000);
      expect(output.stdout.at(-1)).toBe("α");
      expect(output.stderrTruncated).toBe(false);
      expect(output.stderr).toHaveLength(1_000_000);
    }),
  );

  it.effect("rejects a nonzero exit by default and returns the capped streams when allowed", () =>
    Effect.gen(function* () {
      const { process } = yield* SourceControlHost;
      const input = {
        ...command,
        cwd: import.meta.dirname + "/unavailable-worktree",
        spawnCwd: import.meta.dirname,
        env: { TEST_FORGE_WARNING: "warning" },
        args: [
          "-e",
          "process.stdin.pipe(process.stdout); process.stderr.write(process.env.TEST_FORGE_WARNING); process.exitCode = 7",
        ],
        stdin: "α\n\0β",
        maxOutputBytes: 6,
      };
      const error = yield* Effect.flip(process.run(input));
      expect(error).toMatchObject({
        _tag: "VcsProcessExitError",
        operation: command.operation,
        cwd: input.cwd,
        exitCode: 7,
        argumentCount: 2,
      });
      const output = yield* process.run({ ...input, allowNonZeroExit: true });
      expect(output).toEqual({
        exitCode: 7,
        stdout: input.stdin,
        stderr: "warnin",
        stdoutTruncated: false,
        stderrTruncated: true,
      });
    }),
  );
});
