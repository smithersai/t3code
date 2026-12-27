import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as PlatformError from "effect/PlatformError";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import { ChildProcessSpawner } from "effect/process";

import * as CodexError from "../errors.ts";
import { makeInMemoryStdio, makeTerminationError } from "./stdio.ts";

describe("Codex App Server child process termination", () => {
  it.effect("retains the process identifier and exact exit-status cause", () =>
    Effect.gen(function* () {
      const rootCause = new Error("private process diagnostics");
      const cause = PlatformError.systemError({
        _tag: "Unknown",
        module: "ChildProcess",
        method: "exitCode",
        cause: rootCause,
      });
      const error = yield* makeTerminationError({
        pid: ChildProcessSpawner.ProcessId(52),
        exitCode: Effect.fail(cause),
      });

      assert.instanceOf(error, CodexError.CodexAppServerTransportError);
      assert.equal(error.pid, 52);
      assert.strictEqual(error.cause, cause);
      assert.equal(
        error.message,
        "Codex App Server transport operation 'read-process-exit-status' failed.",
      );
      assert.notInclude(error.message, rootCause.message);
    }),
  );

  it.effect("reports a clean child exit as a process exit with code 0 and its pid", () =>
    Effect.gen(function* () {
      const error = yield* makeTerminationError({
        pid: ChildProcessSpawner.ProcessId(52),
        exitCode: Effect.succeed(ChildProcessSpawner.ExitCode(0)),
      });

      assert.instanceOf(error, CodexError.CodexAppServerProcessExitedError);
      assert.strictEqual(error.code, 0);
      assert.strictEqual(error.pid, 52);
    }),
  );
});

describe("in-memory stdio", () => {
  it.effect("decodes a multi-byte UTF-8 character split across stdout chunks", () =>
    Effect.gen(function* () {
      const { stdio, output } = yield* makeInMemoryStdio();

      yield* Stream.make(new Uint8Array([0xe2, 0x82]), new Uint8Array([0xac])).pipe(
        Stream.run(stdio.stdout()),
      );

      const first = yield* Queue.take(output);
      const second = yield* Queue.take(output);

      assert.deepEqual([first, second], ["", "\u20ac"]);
      assert.equal(first + second, "\u20ac");
    }),
  );
});
