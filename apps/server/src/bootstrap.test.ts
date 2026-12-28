// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFS from "node:fs";
import * as NodeStream from "node:stream";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as FileSystem from "effect/FileSystem";
import * as Schema from "effect/Schema";
import * as Effect from "effect/Effect";
import { vi } from "vite-plus/test";
import * as HostProcess from "@t3tools/shared/HostProcess";

import { readBootstrapEnvelope } from "./bootstrap.ts";
import { assertNone, assertSome } from "@effect/vitest/utils";

const openSyncInterceptor = vi.hoisted(() => ({
  failPath: null as string | null,
  errorCode: "ENXIO",
}));
const fstatSyncInterceptor = vi.hoisted(() => ({ failFd: null as number | null }));
const createReadStreamInterceptor = vi.hoisted(() => ({
  stream: null as NodeStream.Readable | null,
}));

vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return {
    ...actual,
    createReadStream: (...args: Parameters<typeof actual.createReadStream>) =>
      createReadStreamInterceptor.stream ?? actual.createReadStream(...args),
    openSync: (...args: Parameters<typeof actual.openSync>) => {
      const [filePath, flags] = args;
      if (
        typeof filePath === "string" &&
        filePath === openSyncInterceptor.failPath &&
        flags === "r"
      ) {
        const error = new Error(`open failed with ${openSyncInterceptor.errorCode}`);
        Object.assign(error, { code: openSyncInterceptor.errorCode });
        throw error;
      }
      return (actual.openSync as (...a: typeof args) => number)(...args);
    },
    fstatSync: (...args: Parameters<typeof actual.fstatSync>) => {
      if (args[0] === fstatSyncInterceptor.failFd) {
        const error = new Error("permission denied");
        Object.assign(error, { code: "EACCES" });
        throw error;
      }
      return (actual.fstatSync as (...a: typeof args) => NodeFS.Stats)(...args);
    },
  };
});

const windowsHost = HostProcess.Platform.defaultValue() === "win32";
const nullDevice = windowsHost ? "\\\\.\\NUL" : "/dev/null";
const closeIfOpen = (fd: number) => {
  try {
    NodeFS.closeSync(fd);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EBADF") throw error;
  }
};

// Windows auto-closes the inherited fd; POSIX reopens it, leaving the original for the test to close.
const openBootstrapInputFd = (filePath: string) =>
  Effect.acquireRelease(
    Effect.sync(() => NodeFS.openSync(filePath, "r")),
    (fd) => (windowsHost ? Effect.void : Effect.sync(() => closeIfOpen(fd))),
  );

const TestEnvelopeSchema = Schema.Struct({ mode: Schema.String });
const encodeTestEnvelopeSchema = Schema.encodeEffect(Schema.fromJsonString(TestEnvelopeSchema));

// The win32 branch reads the given fd directly instead of reopening it by path.
const readFromStream = Effect.fn(function* (stream: NodeStream.Readable) {
  const fd = yield* Effect.acquireRelease(
    Effect.sync(() => NodeFS.openSync(nullDevice, "r")),
    (openFd) => Effect.sync(() => closeIfOpen(openFd)),
  );
  createReadStreamInterceptor.stream = stream;
  return yield* readBootstrapEnvelope(TestEnvelopeSchema, fd).pipe(
    Effect.provideService(HostProcess.Platform, "win32"),
    Effect.ensuring(
      Effect.sync(() => {
        createReadStreamInterceptor.stream = null;
      }),
    ),
  );
});

it.layer(NodeServices.layer)("readBootstrapEnvelope", (it) => {
  it.effect("reads a bootstrap envelope from a provided fd", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const filePath = yield* fs.makeTempFileScoped({ prefix: "t3-bootstrap-", suffix: ".ndjson" });

      yield* fs.writeFileString(
        filePath,
        `${yield* encodeTestEnvelopeSchema({ mode: "desktop" })}\n`,
      );

      const fd = yield* openBootstrapInputFd(filePath);

      const payload = yield* readBootstrapEnvelope(TestEnvelopeSchema, fd, { timeoutMs: 100 });
      assertSome(payload, {
        mode: "desktop",
      });
    }),
  );

  it.effect("falls back to reading the inherited fd when path duplication fails", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const filePath = yield* fs.makeTempFileScoped({ prefix: "t3-bootstrap-", suffix: ".ndjson" });

      yield* fs.writeFileString(
        filePath,
        `${yield* encodeTestEnvelopeSchema({ mode: "desktop" })}\n`,
      );

      // The fallback stream auto-closes asynchronously; a finalizer would race and cause EBADF.
      const fd = NodeFS.openSync(filePath, "r");

      openSyncInterceptor.failPath = `/proc/self/fd/${fd}`;
      try {
        const payload = yield* readBootstrapEnvelope(TestEnvelopeSchema, fd, {
          timeoutMs: 100,
        }).pipe(Effect.provideService(HostProcess.Platform, "linux"));
        assertSome(payload, {
          mode: "desktop",
        });
      } finally {
        openSyncInterceptor.failPath = null;
      }
    }),
  );

  it.effect("returns none when the fd is unavailable", () =>
    Effect.gen(function* () {
      const fd = NodeFS.openSync(nullDevice, "r");
      NodeFS.closeSync(fd);

      const payload = yield* readBootstrapEnvelope(TestEnvelopeSchema, fd, { timeoutMs: 100 });
      assertNone(payload);
    }),
  );

  it.effect.skipIf(windowsHost)("fails with a typed error when reading the fd fails", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const directory = yield* fs.makeTempDirectoryScoped({ prefix: "t3-bootstrap-" });
      // A directory opens and stats normally but fails on read. The stream closes this fd itself.
      const fd = NodeFS.openSync(directory, "r");

      const error = yield* readBootstrapEnvelope(TestEnvelopeSchema, fd).pipe(
        Effect.provideService(HostProcess.Platform, "win32"),
        Effect.flip,
      );
      assert.equal(error._tag, "BootstrapEnvelopeReadError");
    }),
  );

  it.effect("returns none when reading reports an unavailable fd", () =>
    Effect.gen(function* () {
      const stream = new NodeStream.Readable({
        read() {
          this.destroy(Object.assign(new Error("bad file descriptor"), { code: "EBADF" }));
        },
      });
      assertNone(yield* readFromStream(stream));
    }),
  );

  it.effect("releases the stream after an envelope without waiting for EOF", () =>
    Effect.gen(function* () {
      const stream = new NodeStream.PassThrough();
      stream.write(`${yield* encodeTestEnvelopeSchema({ mode: "desktop" })}\n`);

      assertSome(yield* readFromStream(stream), { mode: "desktop" });
      assert.isTrue(stream.destroyed);
      // A late close failure must not surface as an unhandled error.
      stream.emit("error", Object.assign(new Error("close failed"), { code: "EIO" }));
    }),
  );

  it.effect("releases the stream after a malformed envelope", () =>
    Effect.gen(function* () {
      const stream = new NodeStream.PassThrough();
      stream.write("{ not json\n");

      const error = yield* Effect.flip(readFromStream(stream));
      assert.equal(error._tag, "BootstrapEnvelopeDecodeError");
      assert.isTrue(stream.destroyed);
    }),
  );
});
