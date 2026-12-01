import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { lower } from "@t3tools/onto";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schema from "effect/Schema";

import * as T3 from "@t3tools/contracts/ontology";
import {
  decideProviderEventMove,
  ENFORCED_PROVIDER_LIFECYCLES,
  isEnforcedRefusal,
  providerMoveMemory,
} from "./ProviderEventMoves.vibe";
import * as Providers from "@t3tools/provider-core/server/providers.onto";

const PROVIDERS_SOURCE = `${import.meta.dirname}/../../../../packages/provider-core/src/server/providers.onto`;

const SESSION_STATES = T3.ProviderSessionStatusStates;
const TURN_STATES = T3.ProviderTurnStatusStates;

const session = (status: T3.ProviderSessionStatus) =>
  ({ id: "session-1", status }) as unknown as T3.ProviderSession;
const turn = (status: T3.ProviderTurnStatus) =>
  ({ id: "turn-1", status }) as unknown as T3.ProviderTurn;

it.effect("providers.onto.vibe is exactly what providers.onto lowers to", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const source = yield* fs.readFileString(PROVIDERS_SOURCE);
    const lowered = yield* lower(source, { uses: { T3: T3.ontology } });
    assert.strictEqual(lowered.code, yield* fs.readFileString(`${PROVIDERS_SOURCE}.vibe`));
  }).pipe(Effect.provide(NodeServices.layer)),
);

it("says in one line what Codex sending a turn snapshot does", () => {
  assert.deepStrictEqual(Providers.ProviderEvent["provider_turn.updated"], {
    does: "moves",
    object: "ProviderTurn",
    field: "providerTurn",
    causes: [
      "OpenProviderTurn",
      "StartProviderTurn",
      "CompleteProviderTurn",
      "InterruptProviderTurn",
      "FailProviderTurn",
      "CancelProviderTurn",
      "BeginRun",
      "AdoptRun",
      "ReopenRun",
    ],
    reason: null,
  });
  assert.isTrue(Providers.CodexProvider.sends.includes("provider_turn.updated"));
  assert.isFalse(Providers.CodexProvider.sends.includes("provider_session.updated"));
});

it("declares one provider per driver", () => {
  const providers = [
    Providers.CodexProvider,
    Providers.ClaudeProvider,
    Providers.OpenCodeProvider,
    Providers.CursorProvider,
    Providers.PiProvider,
    Providers.MuseProvider,
    Providers.GrokProvider,
    Providers.FxProvider,
    Providers.AcpRegistryProvider,
    Providers.AntigravityProvider,
  ];
  assert.strictEqual(new Set(providers.map((provider) => provider.driver)).size, providers.length);
});

it("names the action a turn snapshot takes and refuses a move out of a terminal state", () => {
  assert.deepStrictEqual(Providers.decideProviderTurnUpdated(turn("running"), turn("completed")), {
    _tag: "Moved",
    event: "provider_turn.updated",
    action: "CompleteProviderTurn",
    from: "running",
    to: "completed",
  });
  assert.deepStrictEqual(Providers.decideProviderTurnUpdated(undefined, turn("running")), {
    _tag: "Moved",
    event: "provider_turn.updated",
    action: "OpenProviderTurn",
    from: "new",
    to: "running",
  });
  const back = Providers.decideProviderTurnUpdated(turn("completed"), turn("running"));
  assert.strictEqual(back._tag, "Refused");
});

it("remembers each snapshot so the next one is decided from it", () => {
  const memory = providerMoveMemory(session("ready"));
  const event = (status: T3.ProviderSessionStatus) =>
    ({
      type: "provider_session.updated",
      driver: "opencode",
      providerSession: session(status),
    }) as never;
  assert.deepStrictEqual(decideProviderEventMove(memory, event("running")), {
    _tag: "Moved",
    event: "provider_session.updated",
    action: "BeginProviderWork",
    from: "ready",
    to: "running",
  });
  assert.strictEqual(decideProviderEventMove(memory, event("running"))?._tag, "Unchanged");
  assert.strictEqual(decideProviderEventMove(memory, event("ready"))?._tag, "Moved");
  assert.strictEqual(decideProviderEventMove(memory, { type: "plan.updated" } as never), undefined);
});

// Any pair of session states: the decider moves exactly when the lifecycle has a provider move between them.
it.prop(
  "every provider session snapshot is decided by the lifecycle",
  { from: Schema.Literals(SESSION_STATES), to: Schema.Literals(SESSION_STATES) },
  ({ from, to }) => {
    const decision = Providers.decideProviderSessionUpdated(session(from), session(to));
    const moves = T3.ProviderSessionStatusMoves(from);
    const lawful = Providers.decideProviderSessionUpdatedActions.filter((action) =>
      (moves[action] ?? []).includes(to),
    );
    if (from === to) return decision._tag === "Unchanged";
    if (lawful.length > 0) return decision._tag === "Moved" && decision.action === lawful[0];
    return decision._tag === "Refused" && decision.cause === "NoMove";
  },
  { arbitrary: { runs: 300, seed: 20261201 } },
);

// Any sequence of turn snapshots: remembering them gives the same decisions as deciding each pair directly
// from the last snapshot the lifecycle allowed.
it.prop(
  "a run of turn snapshots is decided pair by pair",
  { statuses: Schema.Array(Schema.Literals(TURN_STATES)) },
  ({ statuses }) => {
    const memory = providerMoveMemory(session("ready"));
    let previous: T3.ProviderTurn | undefined;
    for (const status of statuses) {
      const next = turn(status);
      const remembered = decideProviderEventMove(memory, {
        type: "provider_turn.updated",
        driver: "codex",
        providerTurn: next,
      } as never);
      const direct = Providers.decideProviderTurnUpdated(previous, next);
      if (JSON.stringify(remembered) !== JSON.stringify(direct)) return false;
      // An enforced lifecycle forgets a snapshot it refuses.
      if (!isEnforcedRefusal(direct)) previous = next;
    }
    return true;
  },
  { arbitrary: { runs: 300, seed: 20261201 } },
);

// Any run of session snapshots under enforcement: the remembered session only ever takes a declared provider
// move, so every Moved decision chains from the state the one before it reached, and a refused snapshot is
// forgotten (the next one is decided from the state the session really holds).
it.prop(
  "an enforced lifecycle remembers only the moves it allows",
  { statuses: Schema.Array(Schema.Literals(SESSION_STATES)) },
  ({ statuses }) => {
    if (!ENFORCED_PROVIDER_LIFECYCLES.has("ProviderSessionStatus")) return true;
    const memory = providerMoveMemory(session("ready"));
    let held: T3.ProviderSessionStatus = "ready";
    for (const status of statuses) {
      const move = decideProviderEventMove(memory, {
        type: "provider_session.updated",
        driver: "pi",
        providerSession: session(status),
      } as never);
      if (move === undefined) return false;
      if (move._tag === "Refused") {
        if (!isEnforcedRefusal(move) || move.from !== held) return false;
        continue;
      }
      if (move._tag === "Moved") {
        if (move.from !== held) return false;
        const allowed: Readonly<Record<string, ReadonlyArray<string> | undefined>> =
          T3.ProviderSessionStatusMoves(held);
        if (!(allowed[move.action] ?? []).includes(move.to)) return false;
      }
      held = status;
    }
    return memory.sessions.get("session-1")?.status === held;
  },
  { arbitrary: { runs: 300, seed: 20261201 } },
);

// Codex, after a provider switch, first reports a turn this session never saw, already completed.
it("opens a turn first seen completed, the move Codex makes after a switch", () => {
  assert.deepStrictEqual(Providers.decideProviderTurnUpdated(undefined, turn("completed")), {
    _tag: "Moved",
    event: "provider_turn.updated",
    action: "OpenProviderTurn",
    from: "new",
    to: "completed",
  });
});

// Any run of turn snapshots, in any order: provider lifecycles are observed until a replay-wide census
// refuses nothing in them, and the census does not cover provider switching yet. So no turn snapshot is
// dropped: each one is remembered and flows on, refused or not. Enforcing ProviderTurnStatus dropped
// Codex's first-seen completed turn and hung every ProviderSwitch case.
it.prop(
  "every provider turn snapshot flows on, refused or not",
  { statuses: Schema.Array(Schema.Literals(TURN_STATES.filter((status) => status !== "new"))) },
  ({ statuses }) => {
    const memory = providerMoveMemory(session("ready"));
    for (const status of statuses) {
      const move = decideProviderEventMove(memory, {
        type: "provider_turn.updated",
        driver: "codex",
        providerTurn: turn(status),
      } as never);
      if (move === undefined || isEnforcedRefusal(move)) return false;
      if (memory.turns.get("turn-1")?.status !== status) return false;
    }
    return true;
  },
  { arbitrary: { runs: 300, seed: 20261201 } },
);

it("lets Pi end its own session from ready, the move the replays make", () => {
  assert.deepStrictEqual(
    Providers.decideProviderSessionUpdated(session("ready"), session("stopped")),
    {
      _tag: "Moved",
      event: "provider_session.updated",
      action: "EndProviderSession",
      from: "ready",
      to: "stopped",
    },
  );
  assert.strictEqual(
    Providers.decideProviderSessionUpdated(session("running"), session("stopped"))._tag,
    "Refused",
  );
});

// Every declared provider has capabilities, and the ACP providers start from the ACP registry's.
it("declares what every provider can do", () => {
  const all = [
    Providers.CodexCapabilities,
    Providers.ClaudeCapabilities,
    Providers.OpenCodeCapabilities,
    Providers.CursorCapabilities,
    Providers.PiCapabilities,
    Providers.MuseCapabilities,
    Providers.AcpRegistryCapabilities,
    Providers.GrokCapabilities,
    Providers.FxCapabilities,
    Providers.AntigravityCapabilities,
  ];
  for (const capabilities of all) assert.strictEqual(Object.keys(capabilities).length, 12);
  assert.strictEqual(Providers.CodexCapabilities.runtimePolicy.enforcement, "native");
  assert.isFalse(Providers.AcpRegistryCapabilities.tools.supportsMcpTools);
  assert.isTrue(Providers.GrokCapabilities.tools.supportsMcpTools);
  assert.strictEqual(
    Providers.GrokCapabilities.identity,
    Providers.AcpRegistryCapabilities.identity,
    "a group Grok does not change is the registry's own",
  );
});
