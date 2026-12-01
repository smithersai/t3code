import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import { lower, Onto } from "@t3tools/onto";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import * as Backend from "./backend.onto.vibe";
import type { BackendManagerState } from "./DesktopBackendManager.vibe";

const Flags = {
  desiredRunning: Schema.Boolean,
  ready: Schema.Boolean,
  active: Schema.Boolean,
  restartScheduled: Schema.Boolean,
  restartAttempt: Schema.Int.pipe(Schema.check(Schema.isBetween({ minimum: 0, maximum: 8 }))),
};

function stateOf(flags: {
  readonly desiredRunning: boolean;
  readonly ready: boolean;
  readonly active: boolean;
  readonly restartScheduled: boolean;
  readonly restartAttempt: number;
}): BackendManagerState {
  return {
    desiredRunning: flags.desiredRunning,
    ready: flags.ready,
    config: Option.none(),
    // Only presence matters to the ontology; the run and the fiber are opaque to it.
    active: flags.active ? (Option.some({}) as BackendManagerState["active"]) : Option.none(),
    restartAttempt: flags.restartAttempt,
    preflightFailureAttempt: 0,
    restartFiber: flags.restartScheduled
      ? (Option.some({}) as BackendManagerState["restartFiber"])
      : Option.none(),
    nextRunId: 1,
  };
}

describe("backend.onto", () => {
  it.effect("backend.onto.vibe is exactly what backend.onto lowers to", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const source = yield* fs.readFileString(`${import.meta.dirname}/backend.onto`);
      const lowered = yield* fs.readFileString(`${import.meta.dirname}/backend.onto.vibe`);
      assert.strictEqual((yield* lower(source)).code, lowered);
    }).pipe(Effect.provide(NodeServices.layer)),
  );

  it("says what a user may do to the backend in each phase", () => {
    const userActions = (phase: Backend.BackendPhase) =>
      Onto.validActions(Backend.ontology, "DesktopBackend", phase, "user").map(
        (action) => action.name,
      );
    assert.deepStrictEqual(userActions("stopped"), ["StartBackend", "StopBackend"]);
    assert.deepStrictEqual(userActions("ready"), ["StartBackend", "StopBackend"]);
    assert.deepStrictEqual(userActions("restarting"), ["StartBackend", "StopBackend"]);
  });

  // The class of input: every combination of the four flags the phase is spread
  // over. Each decider the manager now asks must agree with the condition it replaced.
  it.prop(
    "decides restarts and readiness exactly as the hand-written conditions did",
    Flags,
    (flags) => {
      const state = stateOf(flags);
      const scheduled =
        Backend.decideScheduleBackendRestart(state, { reason: "exit" })._tag === "Allowed";
      assert.strictEqual(scheduled, !(!state.desiredRunning || Option.isSome(state.restartFiber)));
      const restarts = Backend.decideRunScheduledRestart(state, {})._tag === "Allowed";
      assert.strictEqual(restarts, state.desiredRunning);
      const readiness = Backend.readiness(state);
      const before = !state.desiredRunning
        ? { done: true, ready: false }
        : state.ready
          ? { done: true, ready: true }
          : { done: false, ready: false };
      assert.deepStrictEqual(
        { done: readiness !== "pending", ready: readiness === "ready" },
        before,
      );
    },
    { arbitrary: { seed: 20261201, runs: 200 } },
  );
});
