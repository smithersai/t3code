import { describe, expect, it } from "@effect/vitest";
import { AcpSessionRuntime } from "@t3tools/provider-acp/server/AcpSessionRuntime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import type { SessionConfigOption } from "effect-acp/compat";
import { GrokSettings } from "../settings.ts";
import { GROK_DEFAULT_INSTANCE_ID as instanceId, makeGrokAcpAdapterFlavor } from "./adapter.ts";

const flavor = makeGrokAcpAdapterFlavor(
  {
    instanceId,
    settings: Schema.decodeSync(GrokSettings)({}),
    hostPlatform: "linux",
    environment: {},
    selfInvocation: { command: "unused", entrypoint: undefined },
  },
  "/unused",
);

function setup(currentModelId: string, protocolVersion = 1) {
  return {
    sessionId: "test",
    initializeResult: { protocolVersion },
    sessionSetupResult: {
      models: {
        currentModelId,
        availableModels: [
          {
            modelId: "a",
            name: "A",
            _meta: {
              reasoningEfforts: [{ value: "high" }, { id: "xhigh" }],
              reasoningEffort: "high",
              totalContextTokens: 256000,
            },
          },
          {
            modelId: "b",
            name: "B",
            _meta: { supportsReasoningEffort: false, totalContextTokens: 64000 },
          },
        ],
      },
    },
    modelConfigId: undefined,
  };
}

function recordingRuntime(config: ReadonlyArray<SessionConfigOption> = []) {
  const calls: Array<unknown> = [];
  const layer = Layer.mock(AcpSessionRuntime, {
    processContainment: "none",
    getEvents: () => Stream.empty,
    getConfigOptions: Effect.succeed(config),
    setSessionModel: (modelId, meta) =>
      Effect.sync(() => {
        calls.push({ modelId, meta });
        return {};
      }),
    setModel: (modelId) =>
      Effect.sync(() => {
        calls.push({ modelId });
      }),
  });
  return { calls, layer };
}

const select = Effect.fn("test.Grok.select")(function* (
  current: string,
  model: string,
  effort?: string,
  protocolVersion = 1,
) {
  const runtime = yield* AcpSessionRuntime;
  if (!flavor.applyModelSelection) throw new Error("Expected Grok model selection");
  return yield* flavor.applyModelSelection({
    runtime,
    startResult: setup(current, protocolVersion),
    modelSelection: {
      instanceId,
      model,
      options: effort ? [{ id: "reasoningEffort", value: effort }] : [],
    },
  });
});

describe("Grok chat model selection", () => {
  it("resolves the product alias against the active model for context size", () => {
    const selection = { instanceId, model: "grok-build" };
    expect(flavor.getModelContextWindow?.(selection, setup("a"))).toBe(256000);
    expect(flavor.getModelContextWindow?.(selection, setup("b"))).toBe(64000);
  });

  it.effect("restores an explicit model when ACP refreshes the current model", () => {
    const { calls, layer } = recordingRuntime();
    return Effect.gen(function* () {
      expect(yield* select("a", "b")).toBe("b");
      expect(yield* select("b", "a")).toBe("a");
      expect(calls).toEqual([{ modelId: "b" }, { modelId: "a" }]);
    }).pipe(Effect.provide(layer));
  });

  it.effect(
    "applies a legacy effort change and restores the original effort through the alias",
    () => {
      const { calls, layer } = recordingRuntime();
      return Effect.gen(function* () {
        yield* select("a", "a", "xhigh");
        yield* select("a", "grok-build", "high");
        expect(calls).toEqual([
          { modelId: "a", meta: { reasoningEffort: "xhigh" } },
          { modelId: "a", meta: { reasoningEffort: "high" } },
        ]);
      }).pipe(Effect.provide(layer));
    },
  );

  it.effect("only sends explicitly requested efforts offered by the target model", () => {
    const { calls, layer } = recordingRuntime();
    return Effect.gen(function* () {
      yield* select("a", "a");
      yield* select("a", "a", "unlisted");
      yield* select("a", "b", "high");
      yield* select("b", "a", "xhigh");
      expect(calls).toEqual([
        { modelId: "b" },
        { modelId: "a", meta: { reasoningEffort: "xhigh" } },
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("leaves native reasoning options to the shared ACP config path", () => {
    const { calls, layer } = recordingRuntime([
      { type: "select", id: "reasoningEffort", name: "Effort", currentValue: "high", options: [] },
      {
        type: "select",
        id: "model",
        name: "Model",
        category: "model",
        currentValue: "a",
        options: [],
      },
    ]);
    return Effect.gen(function* () {
      yield* select("a", "a", "xhigh");
      yield* select("a", "a", "xhigh", 2);
      yield* select("a", "b", "xhigh", 2);
      expect(calls).toEqual([{ modelId: "b" }]);
    }).pipe(Effect.provide(layer));
  });
});
