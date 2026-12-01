import { describe, expect, it } from "@effect/vitest";
import * as Ontology from "@t3tools/contracts/ontology";
import * as Schema from "effect/Schema";

// Mobile shows a stopped run, a run still setting up and a checkpoint with a diff from the
// shared ontology's derived values. Each must answer exactly as the rule mobile wrote by hand
// before (threadActivity.vibe, use-thread-composer-state.vibe, reviewModel.vibe).
describe("status displays read the ontology", () => {
  // The class of input: a run or a checkpoint in every state its lifecycle declares.
  it.prop(
    "a run is stopped and setting up exactly when the hand-written rules said so",
    { status: Schema.Literals(Ontology.RunStatusStates) },
    ({ status }) => {
      expect(Ontology.isStopped({ status })).toBe(
        status === "interrupted" || status === "cancelled",
      );
      expect(Ontology.isSettingUp({ status })).toBe(
        status === "preparing" || status === "starting",
      );
    },
    { arbitrary: { seed: 20261201, runs: 200 } },
  );

  it.prop(
    "a checkpoint has a diff exactly when the hand-written rule said so",
    { status: Schema.Literals(Ontology.CheckpointStatusStates) },
    ({ status }) => {
      expect(Ontology.hasDiff({ status })).toBe(status === "ready");
    },
    { arbitrary: { seed: 20261201, runs: 200 } },
  );
});
