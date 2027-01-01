import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";

import { CodexAppServerClient } from "./client.ts";
import * as CodexError from "./errors.ts";
import * as Replay from "./replay.ts";

const transcript = {
  provider: "codex",
  protocol: "codex.app-server",
  version: "test",
} as const;

const replay = Effect.fn("test.replay")(function* (
  method: string,
  config: Record<string, unknown>,
) {
  return yield* CodexAppServerClient.use((client) => client.raw.request(method, {})).pipe(
    Effect.provide(
      Replay.layerReplay({
        ...transcript,
        scenario: "recorder config",
        metadata: { recorderThreadConfigKeys: ["recorder_only"] },
        entries: [
          { type: "expect_outbound", frame: { id: 1, method, params: { config } } },
          { type: "emit_inbound", frame: { id: 1, result: "ok" } },
        ],
      }),
    ),
  );
});

it.effect.each(["thread/start", "thread/resume", "thread/fork"])(
  "matches omitted configuration to recorder-only settings on %s",
  (method) =>
    Effect.gen(function* () {
      assert.equal(yield* replay(method, { recorder_only: true }), "ok");
      assert.equal(yield* replay(method, { mcp_servers: {}, "mcp_servers.local": {} }), "ok");
    }),
);

it.effect.each(["thread/start", "other"])(
  "retains client-owned configuration checks on %s",
  (method) =>
    Effect.gen(function* () {
      const config = method === "thread/start" ? { other: true } : { recorder_only: true };
      const failure = yield* replay(method, config).pipe(
        Effect.match({
          onFailure: (error) => error,
          onSuccess: () => assert.fail("Expected a replay mismatch"),
        }),
      );
      assert.instanceOf(failure, CodexError.CodexAppServerTransportError);
      assert.instanceOf(failure.cause, Replay.CodexAppServerReplayFrameMismatchError);
    }),
);

it.effect("fills only missing thread identities in a mixed-version list", () =>
  Effect.gen(function* () {
    const thread = {
      cliVersion: "0.150.0",
      createdAt: 1,
      cwd: "/tmp/project",
      ephemeral: false,
      modelProvider: "openai",
      preview: "",
      source: "cli",
      status: { type: "idle" },
      turns: [],
      updatedAt: 2,
    } as const;
    const data = [
      { ...thread, id: "legacy" },
      { ...thread, id: "with-session", sessionId: "session-1" },
      { ...thread, id: "with-project", projectId: "project-1" },
      { ...thread, id: "current", sessionId: "session-2", projectId: "project-2" },
    ];
    const result = yield* CodexAppServerClient.use((client) =>
      client.request("thread/list", {}),
    ).pipe(
      Effect.provide(
        Replay.layerReplay({
          ...transcript,
          scenario: "mixed thread identities",
          entries: [
            { type: "expect_outbound", frame: { id: 1, method: "thread/list", params: {} } },
            { type: "emit_inbound", frame: { id: 1, result: { data } } },
          ],
        }),
      ),
    );
    assert.deepEqual(result.data, [
      { ...thread, id: "legacy", sessionId: "legacy", projectId: null },
      { ...thread, id: "with-session", sessionId: "session-1", projectId: null },
      { ...thread, id: "with-project", sessionId: "with-project", projectId: "project-1" },
      { ...thread, id: "current", sessionId: "session-2", projectId: "project-2" },
    ]);
  }),
);

it.effect("defaults missing isBlocking to true and preserves false on replay", () => {
  const method = "item/tool/requestUserInput";
  const params = {
    threadId: "thread-1",
    turnId: "turn-1",
    itemId: "item-1",
    questions: [{ id: "confirm", header: "Confirm", question: "Continue?" }],
  };
  const result = { answers: { confirm: { answers: ["yes"] } } };
  const layer = Replay.layerReplay({
    ...transcript,
    scenario: "user input compatibility",
    entries: [
      { type: "expect_outbound", frame: { method: "initialized" } },
      { type: "emit_inbound", frame: { id: 1, method, params } },
      { type: "expect_outbound", frame: { id: 1, result } },
      { type: "emit_inbound", frame: { id: 2, method, params: { ...params, isBlocking: false } } },
      { type: "expect_outbound", frame: { id: 2, result } },
      { type: "runtime_exit", status: "success" },
    ],
  });

  return Effect.gen(function* () {
    const client = yield* CodexAppServerClient;
    const blocking: Array<boolean> = [];
    yield* client.handleServerRequest(method, (request) =>
      Effect.sync(() => {
        blocking.push(request.isBlocking);
        return result;
      }),
    );
    yield* client.notify("initialized", undefined);
    const exit = yield* client.awaitTermination.pipe(Effect.flip);
    assert.instanceOf(exit, CodexError.CodexAppServerProcessExitedError);
    assert.equal(exit.code, 0);
    assert.deepEqual(blocking, [true, false]);
  }).pipe(Effect.provide(layer));
});

it.effect.each(["error", "cancelled"] as const)(
  "fails a pending request on replay exit with status %s even if a reply follows",
  (status) =>
    Effect.gen(function* () {
      const error = { reason: "provider stopped" };
      const driver = yield* Replay.makeReplayDriver({
        ...transcript,
        scenario: "interrupted request",
        entries: [
          { type: "expect_outbound", frame: { id: 1, method: "thread/list", params: {} } },
          { type: "runtime_exit", status, error },
          { type: "emit_inbound", frame: { id: 1, result: { data: [] } } },
        ],
      });
      const failure = yield* CodexAppServerClient.use((client) =>
        client.request("thread/list", {}).pipe(Effect.flip),
      ).pipe(Effect.provide(Replay.layerReplayWithDriver(driver)));

      assert.instanceOf(failure, CodexError.CodexAppServerTransportError);
      assert.instanceOf(failure.cause, Replay.CodexAppServerReplayRuntimeExitError);
      assert.deepInclude(failure.cause, { cursor: 1, status, error });
      const state = yield* Ref.get(driver.state);
      assert.equal(state.cursor, 2);
      assert.strictEqual(state.failure, failure.cause);
    }),
);
