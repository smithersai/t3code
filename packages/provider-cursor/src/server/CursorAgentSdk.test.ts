import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import type { InteractionUpdate } from "@cursor/sdk";
import { ProviderSessionId, ThreadId } from "@t3tools/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import { vi } from "vite-plus/test";

import * as ProviderEventLoggers from "@t3tools/provider-core/server/ProviderEventLoggers";
import * as CursorAgentSdk from "./CursorAgentSdk.ts";
import * as CursorSdk from "./CursorSdk.ts";

const cursorSdkMock = vi.hoisted(() => {
  const closeExecutionOrder: Array<string> = [];
  const loggedUpdates: Array<string> = [];
  const runOperations: Array<string> = [];
  let agentCloseFailure: unknown;
  let staleRunActive = false;
  const runWait = vi.fn(async () => ({
    id: "run-cursor-agent-sdk-test",
    requestId: "request-cursor-agent-sdk-test",
    status: "finished",
    result: "ok",
    model: { id: "default" },
    durationMs: 1,
  }));
  const runCancel = vi.fn(async () => {});
  const agentClose = vi.fn(() => {
    closeExecutionOrder.push("sdk:agent.close");
    if (agentCloseFailure !== undefined) {
      throw agentCloseFailure;
    }
  });
  const send = vi.fn(
    async (
      _message: unknown,
      options: { readonly onDelta?: (input: { readonly update: unknown }) => Promise<void> },
    ) => {
      runOperations.push("run.start");
      if (staleRunActive) {
        throw new Error("Agent agent-cursor-agent-sdk-test already has active run");
      }
      await options.onDelta?.({
        update: {
          type: "assistant-message-chunk",
          text: "hello",
        },
      });
      return {
        id: "run-cursor-agent-sdk-test",
        agentId: "agent-cursor-agent-sdk-test",
        wait: runWait,
        cancel: runCancel,
      };
    },
  );
  const create = vi.fn(async () => ({
    agentId: "agent-cursor-agent-sdk-test",
    send,
    close: agentClose,
  }));
  const resume = vi.fn(async () => ({
    agentId: "agent-cursor-agent-sdk-test",
    send,
    close: agentClose,
  }));
  const listRuns = vi.fn(async () => {
    runOperations.push("agent.listRuns");
    return {
      items: staleRunActive ? [{ id: "run-stale", status: "running" }] : [],
    };
  });
  const cancelRun = vi.fn(async () => {
    runOperations.push("agent.cancelRun");
    staleRunActive = false;
  });

  return {
    agentClose,
    cancelRun,
    closeExecutionOrder,
    create,
    listRuns,
    loggedUpdates,
    resume,
    runOperations,
    runCancel,
    runWait,
    send,
    setAgentCloseFailure: (failure: unknown) => {
      agentCloseFailure = failure;
    },
    setStaleRunActive: (active: boolean) => {
      staleRunActive = active;
    },
  };
});

vi.mock("./sdk.ts", () => ({
  Agent: {
    create: cursorSdkMock.create,
    resume: cursorSdkMock.resume,
    listRuns: cursorSdkMock.listRuns,
    cancelRun: cursorSdkMock.cancelRun,
    messages: {
      list: vi.fn(async () => []),
    },
  },
  createAgentPlatform: vi.fn(),
  SqliteLocalAgentStore: { open: vi.fn() },
}));

const layerTest = CursorAgentSdk.layer.pipe(
  Layer.provide(
    Layer.succeed(ProviderEventLoggers.ProviderEventLoggers, {
      native: {
        filePath: "cursor-agent-sdk-test.log",
        write: (event: unknown) =>
          Effect.sync(() => {
            const payload =
              typeof event === "object" && event !== null
                ? Reflect.get(Reflect.get(event, "event"), "payload")
                : undefined;
            if (payload?.type === "agent.close") {
              cursorSdkMock.closeExecutionOrder.push("protocol:agent.close");
            }
            if (payload?.type === "interaction.update") {
              cursorSdkMock.loggedUpdates.push(payload.update.text);
            }
          }),
        close: () => Effect.void,
      },
      canonical: undefined,
    }),
  ),
  Layer.provide(CursorSdk.layer),
  Layer.provide(NodeServices.layer),
);

describe("CursorAgentSdkRunner", () => {
  it.effect("preserves the order of buffered and live interaction updates", () =>
    Effect.gen(function* () {
      const logged: string[] = [];
      const received: string[] = [];
      let emitLive!: () => Promise<void>;
      cursorSdkMock.send.mockImplementationOnce(async (_message, { onDelta }) => {
        const emit = (text: string) => onDelta!({ update: { type: "text-delta", text } });
        await emit("A");
        await emit("B");
        emitLive = () => emit("C");
        return {
          id: "run-order",
          agentId: "agent-cursor-agent-sdk-test",
          wait: cursorSdkMock.runWait,
          cancel: cursorSdkMock.runCancel,
        };
      });
      const runner = yield* CursorAgentSdk.makeCursorAgentSdkRunner(
        () =>
          ({ payload }) =>
            Effect.sync(() => {
              if (payload.type === "interaction.update" && payload.update.type === "text-delta") {
                logged.push(payload.update.text);
              }
            }),
      );
      const session = yield* runner.open({
        operation: "create",
        options: { model: { id: "default" }, mode: "agent", local: { cwd: process.cwd() } },
        threadId: ThreadId.make("thread-order"),
        providerSessionId: ProviderSessionId.make("session-order"),
      });
      const run = yield* session.send({
        message: "continue",
        onDelta: (update) =>
          Effect.sync(() => {
            if (update.type !== "text-delta") return;
            received.push(update.text);
            // C arrives during A, while B is still waiting to be delivered.
            if (update.text === "A") void emitLive();
          }),
      });
      yield* run.wait;
      assert.deepStrictEqual(
        { logged, received },
        {
          logged: ["A", "B", "C"],
          received: ["A", "B", "C"],
        },
      );
    }).pipe(Effect.provide(CursorSdk.layer)),
  );

  it.effect("retries a resumed send after cancelling its abandoned local run", () =>
    Effect.gen(function* () {
      cursorSdkMock.runOperations.length = 0;
      cursorSdkMock.listRuns.mockClear();
      cursorSdkMock.cancelRun.mockClear();
      cursorSdkMock.setStaleRunActive(true);

      const runner = yield* CursorAgentSdk.CursorAgentSdkRunner;
      const session = yield* runner.open({
        operation: "resume",
        agentId: "agent-cursor-agent-sdk-test",
        options: { model: { id: "default" }, mode: "agent", local: { cwd: process.cwd() } },
        threadId: ThreadId.make("thread-cursor-agent-sdk-stale-run-test"),
        providerSessionId: ProviderSessionId.make(
          "provider-session-cursor-agent-sdk-stale-run-test",
        ),
      });
      assert.deepStrictEqual(cursorSdkMock.runOperations, []);
      const run = yield* session.send({ message: "continue" });
      yield* run.wait;

      assert.deepStrictEqual(cursorSdkMock.runOperations, [
        "run.start",
        "agent.listRuns",
        "agent.cancelRun",
        "run.start",
      ]);
      assert.deepStrictEqual(cursorSdkMock.listRuns.mock.calls[0], [
        "agent-cursor-agent-sdk-test",
        { runtime: "local", cwd: process.cwd(), limit: 1 },
      ]);
      assert.deepStrictEqual(cursorSdkMock.cancelRun.mock.calls[0], [
        "run-stale",
        {
          runtime: "local",
          cwd: process.cwd(),
        },
      ]);
    }).pipe(Effect.provide(layerTest)),
  );

  it.effect("keeps updates in order when one arrives while buffered updates drain", () =>
    Effect.gen(function* () {
      cursorSdkMock.loggedUpdates.length = 0;
      const textDelta = (text: string): InteractionUpdate => ({ type: "text-delta", text });
      const emitters: Array<(update: InteractionUpdate) => Promise<void>> = [];
      cursorSdkMock.send.mockImplementationOnce(async (_message, options) => {
        const emit = async (update: InteractionUpdate) => {
          await options.onDelta?.({ update });
        };
        emitters.push(emit);
        await emit(textDelta("A"));
        await emit(textDelta("B"));
        return {
          id: "run-cursor-agent-sdk-test",
          agentId: "agent-cursor-agent-sdk-test",
          wait: cursorSdkMock.runWait,
          cancel: cursorSdkMock.runCancel,
        };
      });

      const runner = yield* CursorAgentSdk.CursorAgentSdkRunner;
      const session = yield* runner.open({
        operation: "create",
        options: { model: { id: "default" }, mode: "agent", local: { cwd: process.cwd() } },
        threadId: ThreadId.make("thread-cursor-agent-sdk-order-test"),
        providerSessionId: ProviderSessionId.make("provider-session-cursor-agent-sdk-order-test"),
      });
      const firstStarted = yield* Deferred.make<void>();
      const releaseFirst = yield* Deferred.make<void>();
      const delivered: Array<string> = [];
      const sending = yield* session
        .send({
          message: "continue",
          onDelta: (update) =>
            Effect.gen(function* () {
              if (update.type !== "text-delta") return;
              if (update.text === "A") {
                yield* Deferred.succeed(firstStarted, undefined);
                yield* Deferred.await(releaseFirst);
              }
              delivered.push(update.text);
            }),
        })
        .pipe(Effect.forkScoped);
      yield* Deferred.await(firstStarted);
      const late = emitters[0]!(textDelta("C"));
      yield* Deferred.succeed(releaseFirst, undefined);
      const run = yield* Fiber.join(sending);
      yield* Effect.promise(() => late);
      yield* run.wait;

      assert.deepStrictEqual(delivered, ["A", "B", "C"]);
      assert.deepStrictEqual(cursorSdkMock.loggedUpdates, ["A", "B", "C"]);
    }).pipe(Effect.provide(layerTest)),
  );
});
