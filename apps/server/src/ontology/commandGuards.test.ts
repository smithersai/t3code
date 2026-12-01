import { assert, it } from "@effect/vitest";
import type { OrchestrationV2Subagent } from "@t3tools/contracts";
import { Schema } from "effect";

import * as Ontology from "./t3code.onto.vibe";

// Each command moved from a hand-written guard onto its decider keeps the old guard here, as written in
// Orchestrator.vibe before the move. A property test generates the objects the guard reads and asserts that
// the decider refuses exactly where the old guard refused, with the same message.

const SUBAGENT_STATES = Ontology.SubagentStatusStates;
const ids = { taskId: "node:task" as never, parentThreadId: "thread:parent" as never };

function subagent(fields: {
  readonly status: OrchestrationV2Subagent["status"];
  readonly origin: "app_owned" | "provider_native";
  readonly remote: boolean;
  readonly result: string | null;
}): OrchestrationV2Subagent {
  return {
    id: ids.taskId,
    threadId: ids.parentThreadId,
    childThreadId: null,
    status: fields.status,
    origin: fields.origin,
    result: fields.result,
    ...(fields.remote ? { remoteChild: { stoppedThere: false } } : {}),
  } as never;
}

// delegated_task.remote.stop, before: find the task with the id, origin app_owned, a remote child and a result.
function oldRemoteStopRefuses(task: OrchestrationV2Subagent | undefined): boolean {
  return (
    task === undefined
    || task.origin !== "app_owned"
    || task.remoteChild === undefined
    || task.result === null
  );
}

it.prop(
  "StopRemoteDelegatedTask refuses where the old remote stop guard refused",
  {
    present: Schema.Boolean,
    status: Schema.Literals(SUBAGENT_STATES),
    origin: Schema.Literals(["app_owned", "provider_native"]),
    remote: Schema.Boolean,
    result: Schema.NullOr(Schema.String),
  },
  ({ present, ...fields }) => {
    const task = present ? subagent(fields) : undefined;
    const decision = Ontology.decideStopRemoteDelegatedTask(task, ids);
    // A result is only recorded with a finished status, so the lifecycle's states add no refusal there.
    const reachable = task === undefined || task.result === null
      || ["completed", "failed", "cancelled", "interrupted"].includes(task.status);
    if (!reachable) return true;
    if (decision._tag === "Allowed") return !oldRemoteStopRefuses(task);
    return (
      oldRemoteStopRefuses(task)
      && decision.message
        === "Delegated task node:task is not a finished remote task of thread thread:parent."
    );
  },
  { arbitrary: { runs: 300, seed: 20261201 } },
);

it("StopRemoteDelegatedTask allows a finished remote task", () => {
  const decision = Ontology.decideStopRemoteDelegatedTask(
    subagent({ status: "completed", origin: "app_owned", remote: true, result: "done" }),
    ids,
  );
  assert.strictEqual(decision._tag, "Allowed");
});
