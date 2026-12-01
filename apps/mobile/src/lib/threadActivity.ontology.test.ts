import { assert, describe, it } from "@effect/vitest";
import { RunId } from "@t3tools/contracts";
import * as Ontology from "@t3tools/contracts/ontology";
import * as Schema from "effect/Schema";

import { threadFeedRunIsUnsettled, type ThreadFeedLatestRun } from "./threadActivity.vibe";

// The rule as mobile wrote it before the ontology's isQueued and isBlocking answered it.
function handWritten(run: ThreadFeedLatestRun | null): boolean {
  if (run === null || run.status === "queued") return false;
  return (
    run.completedAt === null ||
    run.status === "preparing" ||
    run.status === "starting" ||
    run.status === "running" ||
    run.status === "waiting"
  );
}

describe("threadFeedRunIsUnsettled", () => {
  // The class of input: a run in every state the ontology declares, completed or not.
  it.prop(
    "settles a run exactly when the hand-written rule did",
    {
      status: Schema.Literals(Ontology.RunStatusStates),
      completedAt: Schema.NullOr(Schema.Literal("2026-12-01T00:00:00.000Z")),
      absent: Schema.Boolean,
    },
    ({ status, completedAt, absent }) => {
      const run: ThreadFeedLatestRun | null = absent
        ? null
        : { runId: RunId.make("run-1"), status, startedAt: null, completedAt };
      assert.strictEqual(threadFeedRunIsUnsettled(run), handWritten(run));
    },
    { arbitrary: { seed: 20261201, runs: 200 } },
  );
});
