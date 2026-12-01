import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import type { ProviderReplayTranscript } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { materializeReplayTranscriptWorkspace } from "@t3tools/provider-testing/replayTranscript";
import {
  decideProviderEventMove,
  ENFORCED_PROVIDER_LIFECYCLES,
  lifecycleOf,
  providerMoveMemory,
  type ProviderEventMove,
  type ProviderLifecycle,
} from "../../provider/ProviderEventMoves.vibe";
import { AcpRegistryOrchestratorReplayHarness } from "../Adapters/AcpRegistryAdapterV2.testkit.ts";
import { ClaudeOrchestratorReplayHarness } from "../Adapters/ClaudeAdapterV2.testkit.ts";
import { CodexOrchestratorReplayHarness } from "../Adapters/CodexAdapterV2.testkit.ts";
import { CursorOrchestratorReplayHarness } from "../Adapters/CursorAdapterV2.testkit.ts";
import { FxOrchestratorReplayHarness } from "../Adapters/FxAdapterV2.testkit.ts";
import { GrokOrchestratorReplayHarness } from "../Adapters/GrokAdapterV2.testkit.ts";
import {
  materializeMuseReplayWorkspace,
  MuseOrchestratorReplayHarness,
} from "../Adapters/MuseAdapterV2.testkit.ts";
import {
  OPENCODE2_HTTP_PROTOCOL,
  OpenCode2OrchestratorReplayHarness,
} from "../Adapters/OpenCode2AdapterV2.testkit.ts";
import { OpenCodeOrchestratorReplayHarness } from "../Adapters/OpenCodeAdapterV2.testkit.ts";
import { PiOrchestratorReplayHarness } from "../Adapters/PiAdapterV2.testkit.ts";
import * as ProviderAdapterRegistry from "../ProviderAdapterRegistry.vibe";
import { ORCHESTRATOR_REPLAY_FIXTURES } from "./fixtures/index.ts";
import {
  readReplayFixtureTranscript,
  runReplayFixture,
  type ReplayFixtureCase,
} from "./ProviderReplayFixtures.ts";
import type { OrchestratorV2ProviderReplayHarness } from "./ProviderReplayHarness.ts";

// Every replay fixture of every driver, run with a tap on each provider
// session's adapter events. The tap asks the same decider the event pump asks
// (ProviderEventMoves), from the same session the server attached, so it sees
// the moves the pump sees. Every move a lifecycle refuses is written to the
// evidence file; a lifecycle that is enforced must have none.

const EVIDENCE = new URL(
  "../../../../../packages/onto/docs/evidence/provider-lifecycle-refusals.txt",
  import.meta.url,
);

type Refusal = Extract<ProviderEventMove, { readonly _tag: "Refused" }>;

interface Census {
  readonly refusals: Array<{ readonly run: string; readonly refusal: Refusal }>;
  readonly moves: Map<string, number>;
  readonly runs: Array<string>;
}

const census: Census = { refusals: [], moves: new Map(), runs: [] };

function tapRegistry<E, R>(
  layer: Layer.Layer<ProviderAdapterRegistry.ProviderAdapterRegistryV2, E, R>,
  run: string,
): Layer.Layer<ProviderAdapterRegistry.ProviderAdapterRegistryV2, E, R> {
  const record = (move: ProviderEventMove | undefined) => {
    if (move === undefined) return;
    if (move._tag === "Refused") census.refusals.push({ run, refusal: move });
    else if (move._tag === "Moved") {
      const key = `${move.event} ${move.action}`;
      census.moves.set(key, (census.moves.get(key) ?? 0) + 1);
    }
  };
  return Layer.effect(
    ProviderAdapterRegistry.ProviderAdapterRegistryV2,
    Effect.map(ProviderAdapterRegistry.ProviderAdapterRegistryV2, (registry) => ({
      ...registry,
      get: (instanceId) =>
        Effect.map(registry.get(instanceId), (adapter) => ({
          ...adapter,
          openSession: (input) =>
            Effect.map(adapter.openSession(input), (runtime) => {
              const memory = providerMoveMemory(runtime.providerSession);
              return {
                ...runtime,
                events: runtime.events.pipe(
                  Stream.tap((event) =>
                    Effect.sync(() => record(decideProviderEventMove(memory, event))),
                  ),
                ),
              };
            }),
        })),
    })),
  ).pipe(Layer.provide(layer));
}

function counted<T extends ProviderReplayTranscript, E>(
  harness: OrchestratorV2ProviderReplayHarness<T, E>,
  run: string,
): OrchestratorV2ProviderReplayHarness<T, E> {
  return {
    ...harness,
    makeProviderAdapterRegistryLayer: (transcript, options) =>
      tapRegistry(harness.makeProviderAdapterRegistryLayer(transcript, options), run),
  };
}

function runCounted(input: ReplayFixtureCase) {
  const run = `${input.fixtureName}/${input.driver.driver}`;
  census.runs.push(run);
  switch (input.driver.driver) {
    case "codex":
      return runReplayFixture({
        ...input,
        harness: counted(CodexOrchestratorReplayHarness, run),
        materializeWorkspace: (transcript, workspace) =>
          Effect.succeed(materializeReplayTranscriptWorkspace(transcript, workspace)),
      });
    case "claudeAgent":
      return runReplayFixture({ ...input, harness: counted(ClaudeOrchestratorReplayHarness, run) });
    case "opencode":
      return readReplayFixtureTranscript(input.driver.transcriptFile).pipe(
        Effect.flatMap((transcript) =>
          transcript.protocol === OPENCODE2_HTTP_PROTOCOL
            ? runReplayFixture({
                ...input,
                harness: counted(OpenCode2OrchestratorReplayHarness, run),
              })
            : runReplayFixture({
                ...input,
                harness: counted(OpenCodeOrchestratorReplayHarness, run),
              }),
        ),
      );
    case "muse":
      return runReplayFixture({
        ...input,
        harness: counted(MuseOrchestratorReplayHarness, run),
        materializeWorkspace: materializeMuseReplayWorkspace,
      });
    case "cursor":
      return runReplayFixture({ ...input, harness: counted(CursorOrchestratorReplayHarness, run) });
    case "pi":
      return runReplayFixture({ ...input, harness: counted(PiOrchestratorReplayHarness, run) });
    case "grok":
      return runReplayFixture({ ...input, harness: counted(GrokOrchestratorReplayHarness, run) });
    case "fx":
      return runReplayFixture({ ...input, harness: counted(FxOrchestratorReplayHarness, run) });
    case "acpRegistry":
      return runReplayFixture({
        ...input,
        harness: counted(AcpRegistryOrchestratorReplayHarness, run),
      });
    default:
      return Effect.die(`${run}: the census has no harness for this driver`);
  }
}

const LIFECYCLES: Record<string, ProviderLifecycle> = {
  "provider_session.updated": "ProviderSessionStatus",
  "provider_turn.updated": "ProviderTurnStatus",
};

/** The evidence text: each distinct refusal once, with how often and in which runs it happened. */
function formatCensus(input: Census): string {
  const groups = new Map<string, { count: number; runs: Set<string>; refusal: Refusal }>();
  for (const { run, refusal } of input.refusals) {
    const key = `${LIFECYCLES[refusal.event] ?? refusal.event} ${refusal.event} ${refusal.from} -> ${refusal.to}`;
    const group = groups.get(key) ?? { count: 0, runs: new Set<string>(), refusal };
    group.count += 1;
    group.runs.add(run);
    groups.set(key, group);
  }
  const perLifecycle = (lifecycle: string) =>
    input.refusals.filter(({ refusal }) => LIFECYCLES[refusal.event] === lifecycle).length;
  const lines = [
    "Provider lifecycle refusals across every replay fixture.",
    "Written by apps/server/src/orchestration-v2/testkit/ProviderLifecycleCensus.integration.test.ts",
    "(ONTO_WRITE_EVIDENCE=1 rewrites it; without it the test fails when the replays differ from this file).",
    "",
    `runs: ${input.runs.length}`,
    ...Object.values(LIFECYCLES).map(
      (lifecycle) =>
        `${lifecycle}: ${perLifecycle(lifecycle)} refused, ${ENFORCED_PROVIDER_LIFECYCLES.has(lifecycle) ? "enforced" : "observed"}`,
    ),
    "",
    "# refused moves: lifecycle, event, from -> to, count, runs",
    ...[...groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(
        ([key, group]) =>
          `${key}  x${group.count}  ${[...group.runs].sort().join(", ")}\n    ${group.refusal.message}`,
      ),
    "",
    "# declared moves taken: event, action, count",
    ...[...input.moves.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, count]) => `${key}  x${count}`),
    "",
  ];
  return lines.join("\n");
}

const CASES = ORCHESTRATOR_REPLAY_FIXTURES.flatMap((fixture) =>
  fixture.providers.map((provider) => [fixture.name, provider.driver, fixture, provider] as const),
);

describe("provider lifecycle census", () => {
  it.effect.each(CASES)(
    "replays %s/%s with every provider move decided",
    ([, , fixture, provider]) =>
      runCounted({ fixtureName: fixture.name, buildInput: fixture.buildInput, driver: provider }),
  );

  it.effect(
    "writes every refused move to the evidence, and an enforced lifecycle refuses none",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        assert.strictEqual(census.runs.length, CASES.length, "every replay ran before the census");
        const text = formatCensus(census);
        if (process.env.ONTO_WRITE_EVIDENCE === "1")
          yield* fs.writeFileString(EVIDENCE.pathname, text);
        assert.strictEqual(text, yield* fs.readFileString(EVIDENCE.pathname));
        for (const { refusal, run } of census.refusals) {
          const lifecycle = lifecycleOf(refusal);
          assert.isFalse(
            ENFORCED_PROVIDER_LIFECYCLES.has(lifecycle),
            `${run}: enforced ${lifecycle} refused ${refusal.from} -> ${refusal.to}`,
          );
        }
      }).pipe(Effect.provide(NodeServices.layer)),
  );
});
