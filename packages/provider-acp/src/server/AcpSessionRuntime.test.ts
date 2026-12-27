import { assert, it } from "@effect/vitest";
import * as Cause from "effect/Cause";
import * as Crypto from "effect/Crypto";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Sink from "effect/Sink";
import * as Stream from "effect/Stream";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import { make, type AcpSessionRuntimeEvent } from "./AcpSessionRuntime.ts";

const decodeRequest = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      id: Schema.Union([Schema.Number, Schema.String]),
      method: Schema.String,
      params: Schema.Record(Schema.String, Schema.Unknown),
    }),
  ),
);
const encodeFrame = Schema.encodeUnknownSync(Schema.fromJsonString(Schema.Unknown));

function configOptions(currentValue: unknown) {
  return [
    {
      id: "mode",
      name: "Mode",
      category: "mode",
      type: "select",
      currentValue,
      options: [
        { value: "ask", name: "Ask" },
        { value: "plan", name: "Plan" },
      ],
    },
  ];
}

// Keep the real ACP encoder and reader. The child handle only exchanges frames in memory.
const setup = Effect.fn("test.AcpSessionRuntime.setup")(function* () {
  const incoming = yield* Queue.unbounded<Uint8Array, Cause.Done<void>>();
  const send = (frame: object) =>
    Queue.offer(
      incoming,
      new TextEncoder().encode(encodeFrame({ jsonrpc: "2.0", ...frame }) + "\n"),
    );
  const update = (sessionId: unknown, payload: object) =>
    send({
      method: "session/update",
      params: { sessionId, update: payload },
    });
  const commands = (sessionId: unknown, name: string) =>
    update(sessionId, {
      sessionUpdate: "available_commands_update",
      availableCommands: [{ name, description: "Fixture command" }],
    });
  const calls: Array<ReturnType<typeof decodeRequest>> = [];
  const stdout = Stream.fromQueue(incoming);
  const exit = yield* Deferred.make<ChildProcessSpawner.ExitCode>();
  const spawner = ChildProcessSpawner.make(() =>
    Effect.succeed(
      ChildProcessSpawner.makeHandle({
        pid: ChildProcessSpawner.ProcessId(100),
        exitCode: Deferred.await(exit),
        isRunning: Effect.succeed(true),
        kill: () => Effect.void,
        unref: Effect.succeed(Effect.void),
        stdout,
        all: stdout,
        stderr: Stream.make(new TextEncoder().encode("fixture process exited\n")),
        getInputFd: () => Sink.drain,
        getOutputFd: () => Stream.empty,
        stdin: Sink.forEach((chunk: Uint8Array) =>
          Effect.gen(function* () {
            const call = decodeRequest(new TextDecoder().decode(chunk));
            calls.push(call);
            const { id, method, params } = call;
            if (method === "initialize") {
              yield* send({
                id,
                result: {
                  protocolVersion: 1,
                  agentCapabilities: {
                    loadSession: true,
                    sessionCapabilities: { resume: {}, fork: {} },
                  },
                },
              });
            } else if (method === "session/new") {
              yield* send({
                id,
                result: { sessionId: "root", configOptions: configOptions("ask") },
              });
            } else if (method === "session/set_config_option") {
              yield* send({ id, result: { configOptions: configOptions(params.value) } });
            } else if (params.sessionId === "crash") {
              yield* Deferred.succeed(exit, ChildProcessSpawner.ExitCode(1));
              yield* Queue.end(incoming);
            } else {
              const sessionId = method === "session/fork" ? "forked" : params.sessionId;
              if (sessionId === "rejected" && method === "session/load") {
                yield* commands(sessionId, "rejected");
                yield* send({ id, error: { code: -32603, message: "load failed" } });
                return;
              }
              if (sessionId !== "rejected") {
                yield* commands(sessionId, "stale");
                yield* commands(sessionId, "latest");
                yield* commands("child", "unrelated");
              }
              yield* send({ id, result: method === "session/fork" ? { sessionId } : {} });
            }
          }),
        ),
      }),
    ),
  );
  const runtime = yield* make({
    spawn: { command: "in-memory", args: [], shell: false, extendEnv: false },
    cwd: "/workspace",
    clientInfo: { name: "test", version: "1" },
    additionalDirectories: ["/extra"],
  }).pipe(
    Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
    Effect.provideService(
      Crypto.Crypto,
      Crypto.make({
        randomBytes: (size) => new Uint8Array(size),
        digest: () => Effect.die("unexpected digest"),
      }),
    ),
  );
  const events: Array<AcpSessionRuntimeEvent> = [];
  yield* runtime.getEvents().pipe(
    Stream.runForEach((event) =>
      event._tag === "EventStreamBarrier"
        ? Deferred.succeed(event.acknowledge, undefined)
        : Effect.sync(() => {
            events.push(event);
          }),
    ),
    Effect.forkScoped,
  );
  yield* runtime.start();
  return { runtime, calls, events, update };
});

it.effect("keeps the current mode aligned with setConfigOption responses", () =>
  Effect.gen(function* () {
    const { runtime, calls } = yield* setup();
    yield* runtime.setConfigOption("mode", "plan");
    assert.equal((yield* runtime.getModeState)?.currentModeId, "plan");
    yield* runtime.setMode("ask");
    assert.deepEqual(
      calls
        .filter((call) => call.method === "session/set_config_option")
        .map((call) => call.params.value),
      ["plan", "ask"],
    );
  }),
);

it.effect("keeps the mode option aligned with current_mode_update notifications", () =>
  Effect.gen(function* () {
    const { runtime, calls, update } = yield* setup();
    const received = yield* Deferred.make<void>();
    yield* runtime.handleSessionUpdate(() =>
      Deferred.succeed(received, undefined).pipe(Effect.asVoid),
    );
    yield* update("root", { sessionUpdate: "current_mode_update", currentModeId: "plan" });
    yield* Deferred.await(received);
    assert.equal((yield* runtime.getModeState)?.currentModeId, "plan");
    assert.equal((yield* runtime.getConfigOptions)[0]?.currentValue, "plan");
    yield* runtime.setMode("ask");
    assert.equal(calls.at(-1)?.params.value, "ask");
  }),
);

it.effect.each(["loadSession", "resumeSession", "forkSession"] as const)(
  "passes additional directories and retains early commands on %s",
  (method) =>
    Effect.gen(function* () {
      const { runtime, calls, events } = yield* setup();
      yield* runtime[method]("other");
      yield* runtime.drainEvents;
      const available = events.filter((event) => event._tag === "AvailableCommandsUpdated");
      assert.deepEqual(
        available.map((event) => event.availableCommands.map((command) => command.name)),
        [["latest"]],
      );
      assert.deepEqual(calls.at(-1)?.params.additionalDirectories, ["/extra"]);
    }),
);

it.effect("discards commands from a failed activation before retrying", () =>
  Effect.gen(function* () {
    const { runtime, events } = yield* setup();
    const failed = yield* runtime.loadSession("rejected").pipe(Effect.exit);
    assert.equal(failed._tag, "Failure");
    yield* runtime.resumeSession("rejected");
    yield* runtime.drainEvents;
    assert.isFalse(events.some((event) => event._tag === "AvailableCommandsUpdated"));
  }),
);

it.effect("completes the current assistant item and keeps ids unique across reloads", () =>
  Effect.gen(function* () {
    const { runtime, events, update } = yield* setup();
    const chunks = yield* Queue.unbounded<void>();
    yield* runtime.handleSessionUpdate(({ update }) =>
      update.sessionUpdate === "agent_message_chunk"
        ? Queue.offer(chunks, undefined).pipe(Effect.asVoid)
        : Effect.void,
    );
    const chunk = {
      sessionUpdate: "agent_message_chunk",
      content: { type: "text", text: "hello" },
    };
    yield* update("root", chunk);
    yield* Queue.take(chunks);
    yield* runtime.loadSession("root");
    yield* update("root", chunk);
    yield* Queue.take(chunks);
    yield* runtime.loadSession("other");
    yield* runtime.drainEvents;
    const started = events.filter((event) => event._tag === "AssistantItemStarted");
    const completed = events.filter((event) => event._tag === "AssistantItemCompleted");
    assert.equal(started.length, 2);
    assert.notEqual(started[0]?.itemId, started[1]?.itemId);
    assert.deepEqual(
      completed.map((e) => e.itemId),
      started.map((e) => e.itemId),
    );
  }),
);

it.effect("includes the stderr excerpt when a session load exits", () =>
  Effect.gen(function* () {
    const { runtime } = yield* setup();
    const failure = yield* runtime.loadSession("crash").pipe(
      Effect.match({
        onFailure: (error) => error,
        onSuccess: () => assert.fail("Expected process exit"),
      }),
    );
    assert.equal(failure._tag, "AcpProcessExitedError");
    if (failure._tag === "AcpProcessExitedError")
      assert.include(failure.stderr, "fixture process exited");
  }),
);
