import { assert, it } from "@effect/vitest";
import type { OrchestrationV2Subagent } from "@t3tools/contracts";
import { DateTime, Schema } from "effect";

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
    task === undefined ||
    task.origin !== "app_owned" ||
    task.remoteChild === undefined ||
    task.result === null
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
    const reachable =
      task === undefined ||
      task.result === null ||
      ["completed", "failed", "cancelled", "interrupted"].includes(task.status);
    if (!reachable) return true;
    if (decision._tag === "Allowed") return !oldRemoteStopRefuses(task);
    return (
      oldRemoteStopRefuses(task) &&
      decision.message ===
        "Delegated task node:task is not a finished remote task of thread thread:parent."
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

// runtime-request.delivery.fail, before: nothing on a deleted thread; nothing when the request is gone,
// since the store reads no node for a missing request.
it.prop(
  "FailRuntimeRequestDelivery refuses where the old delivery failure did nothing",
  {
    present: Schema.Boolean,
    status: Schema.Literals(Ontology.RuntimeRequestStatusStates),
    deleted: Schema.Boolean,
  },
  ({ present, status, deleted }) => {
    const request = present ? ({ id: "request:1", status } as never) : undefined;
    const decision = Ontology.decideFailRuntimeRequestDelivery(request, {
      requestId: "request:1" as never,
      threadDeletedAt: deleted ? ("2026-12-01T00:00:00Z" as never) : null,
    });
    const oldDidNothing = deleted || !present;
    return (decision._tag === "Refused") === oldDidNothing;
  },
  { arbitrary: { runs: 300, seed: 20261201 } },
);

const RUN_STATES = Ontology.RunStatusStates;
const BLOCKING = ["preparing", "starting", "running", "waiting"];
const runFields = {
  present: Schema.Boolean,
  status: Schema.Literals(RUN_STATES),
  rooted: Schema.Boolean,
  stopping: Schema.Boolean,
};
function parentRun(fields: {
  readonly present: boolean;
  readonly status: string;
  readonly rooted: boolean;
}) {
  return fields.present
    ? ({
        id: "run:parent",
        status: fields.status,
        rootNodeId: fields.rooted ? "node:root" : null,
      } as never)
    : undefined;
}
function message(decision: {
  readonly _tag: string;
  readonly message?: string;
}): string | undefined {
  return decision._tag === "Refused" ? decision.message : undefined;
}

// delegated_task.request, before: an inactive run, then a stop, then a node outside the run or a run with no root.
it.prop(
  "RequestDelegatedTask refuses where the old delegation guard refused, with its message",
  { ...runFields, node: Schema.Literals(["in-run", "other-run", "no-run", "missing"]) },
  (fields) => {
    const run = parentRun(fields);
    const parentNodeRunId =
      fields.node === "in-run"
        ? "run:parent"
        : fields.node === "other-run"
          ? "run:other"
          : fields.node === "no-run"
            ? null
            : undefined;
    const old =
      !fields.present || !BLOCKING.includes(fields.status)
        ? "Parent run run:parent is not active."
        : fields.stopping
          ? "Parent run run:parent is stopping."
          : fields.node !== "in-run" || !fields.rooted
            ? "Parent node node:asking is not part of active run run:parent."
            : undefined;
    const decision = Ontology.decideRequestDelegatedTask(run, {
      parentRunId: "run:parent" as never,
      parentNodeId: "node:asking" as never,
      stopping: fields.stopping,
      parentNodeRunId: parentNodeRunId as never,
    });
    return message(decision) === old;
  },
  { arbitrary: { runs: 300, seed: 20261201 } },
);

// delegated_task.remote.request, before: an inactive run or one with no root, then a stop.
it.prop(
  "RequestRemoteDelegatedTask refuses where the old remote delegation guard refused, with its message",
  runFields,
  (fields) => {
    const old =
      !fields.present || !BLOCKING.includes(fields.status) || !fields.rooted
        ? "Parent run run:parent is not active."
        : fields.stopping
          ? "Parent run run:parent is stopping."
          : undefined;
    const decision = Ontology.decideRequestRemoteDelegatedTask(parentRun(fields), {
      parentRunId: "run:parent" as never,
      stopping: fields.stopping,
    });
    return message(decision) === old;
  },
  { arbitrary: { runs: 300, seed: 20261201 } },
);

// thread.fork, before: no run for the source point, then a run that is in progress or rolled back.
it.prop(
  "ForkFromRun refuses where the old fork guard refused, with its message",
  { present: Schema.Boolean, status: Schema.Literals(RUN_STATES) },
  ({ present, status }) => {
    const forkable = ["completed", "waiting", "failed", "interrupted", "cancelled"].includes(
      status,
    );
    const old = !present
      ? "No stable source run was found for fork source latest_stable."
      : !forkable
        ? `Fork source run run:parent is ${status}; in-progress and rolled-back runs cannot be forked.`
        : undefined;
    const run = present ? ({ id: "run:parent", status } as never) : undefined;
    return message(Ontology.decideForkFromRun(run, { sourcePointType: "latest_stable" })) === old;
  },
  { arbitrary: { runs: 300, seed: 20261201 } },
);

// thread.merge_back, before: not a fork of the target, then no run, then a run the provider has not
// finished, then no fork transfer. The decider asks for the run first: when the thread is not a fork and
// there is no finished run, it names the run.
it.prop(
  "MergeBackFromRun refuses where the old merge-back guard refused",
  {
    present: Schema.Boolean,
    status: Schema.Literals(RUN_STATES),
    forkOfTarget: Schema.Boolean,
    hasForkTransfer: Schema.Boolean,
  },
  ({ present, status, forkOfTarget, hasForkTransfer }) => {
    const finished = status === "completed" || status === "waiting";
    const oldRefused = !forkOfTarget || !present || !finished || !hasForkTransfer;
    const run = present ? ({ id: "run:parent", status } as never) : undefined;
    const decision = Ontology.decideMergeBackFromRun(run, {
      sourcePointType: "latest_stable",
      sourceThreadId: "thread:fork" as never,
      targetThreadId: "thread:parent" as never,
      forkOfTarget,
      hasForkTransfer,
    });
    if ((decision._tag === "Refused") !== oldRefused) return false;
    // With a finished run, the order and messages are the old ones.
    if (present && finished && !forkOfTarget) {
      return message(decision) === "Thread thread:fork is not a fork of thread:parent.";
    }
    if (present && finished && forkOfTarget && !hasForkTransfer) {
      return message(decision) === "No fork transfer exists between thread:parent and thread:fork.";
    }
    return true;
  },
  { arbitrary: { runs: 300, seed: 20261201 } },
);

// provider-session.detach, before: refused only a session the thread does not have, in any state.
it.prop(
  "the detach command refuses only a session missing from the thread, with its message",
  { present: Schema.Boolean, status: Schema.Literals(Ontology.ProviderSessionStatusStates) },
  ({ present, status }) => {
    const session = present ? ({ id: "session:1", status } as never) : undefined;
    const decision = Ontology.decideReleaseProviderSession(session, {
      providerSessionId: "session:1" as never,
      threadId: "thread:1" as never,
    });
    const missing = decision._tag === "Refused" && decision.cause === "Missing";
    return (
      missing === !present &&
      (!missing ||
        decision.message === "Provider session session:1 does not belong to thread thread:1.")
    );
  },
  { arbitrary: { runs: 300, seed: 20261201 } },
);

// delegated_task.wake-policy and .completion-delivery.*, before: an app-owned task with the id, then (for
// the wake policy) a policy that changes.
it.prop(
  "the delegated task deciders refuse where the old app-owned guards refused, with their messages",
  {
    present: Schema.Boolean,
    status: Schema.Literals(SUBAGENT_STATES),
    origin: Schema.Literals(["app_owned", "provider_native"]),
    wake: Schema.Literals(["always", "settled_only"]),
    asked: Schema.Literals(["always", "settled_only"]),
  },
  ({ present, status, origin, wake, asked }) => {
    const task = present
      ? ({ id: ids.taskId, status, origin, completionWake: wake } as never)
      : undefined;
    const notOwned = !present || origin !== "app_owned";
    const owned = "Delegated task node:task is not an app-owned task of thread thread:parent.";
    const oldWake = notOwned
      ? owned
      : wake === asked
        ? `Delegated task node:task already wakes the parent with completionWake ${asked}.`
        : undefined;
    const input = { ...ids, completionWake: asked as never };
    return (
      message(Ontology.decideSetDelegatedTaskWakePolicy(task, input)) === oldWake &&
      message(Ontology.decideAcknowledgeCompletionDelivery(task, ids)) ===
        (notOwned ? owned : undefined) &&
      message(Ontology.decideDisposeCompletionDelivery(task, ids)) ===
        (notOwned ? owned : undefined)
    );
  },
  { arbitrary: { runs: 300, seed: 20261201 } },
);

// delegated_task.remote.complete, before: an app-owned task with a remote child. Remote tasks start running
// and end in a finished state, so the lifecycle's states add no refusal there.
it.prop(
  "CompleteRemoteDelegatedTask refuses where the old remote completion guard refused, with its message",
  {
    present: Schema.Boolean,
    status: Schema.Literals(["running", "completed", "failed", "cancelled", "interrupted"]),
    origin: Schema.Literals(["app_owned", "provider_native"]),
    remote: Schema.Boolean,
  },
  ({ present, ...fields }) => {
    const task = present ? subagent({ ...fields, result: null }) : undefined;
    const old =
      !present || fields.origin !== "app_owned" || !fields.remote
        ? "Delegated task node:task is not a remote task of thread thread:parent."
        : undefined;
    return message(Ontology.decideCompleteRemoteDelegatedTask(task, ids)) === old;
  },
  { arbitrary: { runs: 300, seed: 20261201 } },
);

// thread.created.record, before: the parent run and its root node, then the target's project, then the
// target run.
it.prop(
  "RecordCreatedThread refuses where the old record guard refused, with its message",
  {
    present: Schema.Boolean,
    status: Schema.Literals(RUN_STATES),
    root: Schema.Literals(["node:root", "node:other", "none"]),
    node: Schema.Literals(["in-run", "other-run", "missing"]),
    sameProject: Schema.Boolean,
    targetRun: Schema.Literals(["none", "found", "elsewhere"]),
  },
  (fields) => {
    const run = fields.present
      ? ({
          id: "run:parent",
          status: fields.status,
          rootNodeId: fields.root === "none" ? null : fields.root,
        } as never)
      : undefined;
    const parentNodeRunId =
      fields.node === "in-run"
        ? "run:parent"
        : fields.node === "other-run"
          ? "run:other"
          : undefined;
    const old =
      !fields.present || fields.node !== "in-run" || fields.root !== "node:root"
        ? "Parent node node:root is not the root of run run:parent."
        : !fields.sameProject
          ? "Target thread thread:child belongs to another project."
          : fields.targetRun === "elsewhere"
            ? "Target run run:child does not belong to thread thread:child."
            : undefined;
    const decision = Ontology.decideRecordCreatedThread(run, {
      parentRunId: "run:parent" as never,
      parentNodeId: "node:root" as never,
      targetThreadId: "thread:child" as never,
      targetRunId: fields.targetRun === "none" ? null : ("run:child" as never),
      parentNodeRunId: parentNodeRunId as never,
      sameProject: fields.sameProject,
      targetRunFound: fields.targetRun === "found",
    });
    return message(decision) === old;
  },
  { arbitrary: { runs: 300, seed: 20261201 } },
);

const PRESENCE = ["active", "archived", "deleted"] as const;
function thread(fields: {
  readonly presence: (typeof PRESENCE)[number];
  readonly settledOverride: "settled" | "active" | null;
  readonly updatedAt: number;
}) {
  const at = DateTime.makeUnsafe(1_000);
  return {
    id: "thread:t",
    deletedAt: fields.presence === "deleted" ? at : null,
    archivedAt: fields.presence === "archived" ? at : null,
    settledOverride: fields.settledOverride,
    updatedAt: DateTime.makeUnsafe(fields.updatedAt),
  } as never;
}

// thread.auto-settle, before: a settle override or a change after the sweep's snapshot, then thread.settle's decider.
it.prop(
  "AutoSettleThread refuses where the old auto-settle guard and SettleThread refused, with the same message",
  {
    presence: Schema.Literals(PRESENCE),
    settledOverride: Schema.NullOr(Schema.Literals(["settled", "active"])),
    updatedAt: Schema.Literals([1_000, 2_000, 3_000]),
  },
  (fields) => {
    const it = thread(fields);
    const input = { threadId: "thread:t" as never, snapshotAt: DateTime.makeUnsafe(2_000) };
    const old =
      fields.settledOverride !== null || fields.updatedAt > 2_000
        ? "Thread thread:t changed before automatic settlement."
        : message(Ontology.decideSettleThread(it, input));
    const now =
      message(Ontology.decideAutoSettleThread(it, input)) ??
      message(Ontology.decideSettleThread(it, input));
    return now === old;
  },
  { arbitrary: { runs: 300, seed: 20261201 } },
);

// thread.delete, before: no guard. A deleted thread is deleted again (its deletedAt kept), so the decider allows every presence.
it.prop(
  "DeleteThread allows every thread the old delete handler accepted",
  {
    presence: Schema.Literals(PRESENCE),
    settledOverride: Schema.NullOr(Schema.Literals(["settled", "active"])),
    updatedAt: Schema.Literals([1_000, 2_000]),
  },
  (fields) => {
    const decision = Ontology.decideDeleteThread(thread(fields), {});
    return decision._tag === "Allowed" && decision.targets.includes("deleted");
  },
  { arbitrary: { runs: 300, seed: 20261201 } },
);

// thread.pull-request-watch.sync, before: the watch the command read ended, or a wake for an inactive thread, then the
// thread's state through SyncThreadPullRequestWatch's old decider (refused only a deleted thread).
it.prop(
  "SyncThreadPullRequestWatch refuses where the old watch check and state check refused, with the same message",
  {
    presence: Schema.Literals(PRESENCE),
    settledOverride: Schema.NullOr(Schema.Literals(["settled", "active"])),
    settled: Schema.Boolean,
    native: Schema.Boolean,
    watch: Schema.Literals(["same", "other", "none"]),
    wake: Schema.Boolean,
  },
  (fields) => {
    const it = {
      ...(thread({ ...fields, updatedAt: 1_000 }) as object),
      settledAt: fields.settled ? DateTime.makeUnsafe(1_000) : null,
      lineage: { relationshipToParent: fields.native ? "subagent" : null },
      creationSource: fields.native ? "provider" : "user",
    } as never as Parameters<typeof Ontology.decideSyncThreadPullRequestWatch>[0] & object;
    const watchStartedAt =
      fields.watch === "same"
        ? "2026-12-01T00:00:00.000Z"
        : fields.watch === "other"
          ? "2026-11-30T00:00:00.000Z"
          : undefined;
    const inactive =
      fields.presence === "archived" ||
      fields.settledOverride === "settled" ||
      fields.settled ||
      fields.native;
    const old =
      watchStartedAt !== "2026-12-01T00:00:00.000Z" || (fields.wake && inactive)
        ? "The pull request watch ended or its thread settled while it was read."
        : fields.presence === "deleted"
          ? "Thread thread:t is deleted."
          : undefined;
    const decision = Ontology.decideSyncThreadPullRequestWatch(it, {
      threadId: "thread:t" as never,
      startedAt: "2026-12-01T00:00:00.000Z",
      ...(fields.wake ? { wake: {} } : {}),
      watchStartedAt,
    });
    return message(decision) === old;
  },
  { arbitrary: { runs: 300, seed: 20261201 } },
);

// prepared-run.progress, before: preparedRunState, a preparing run whose attempt, root node, provider thread and
// preparation item are all on record.
it.prop(
  "ReportPreparedRunProgress refuses where the old preparation check refused, with its message",
  { present: Schema.Boolean, status: Schema.Literals(RUN_STATES), recorded: Schema.Boolean },
  (fields) => {
    const run = fields.present ? ({ id: "run:p", status: fields.status } as never) : undefined;
    const old =
      !fields.present || fields.status !== "preparing" || !fields.recorded
        ? "Run run:p is not awaiting workspace preparation."
        : undefined;
    const decision = Ontology.decideReportPreparedRunProgress(run, {
      runId: "run:p" as never,
      preparationRecorded: fields.recorded,
    });
    return message(decision) === old;
  },
  { arbitrary: { runs: 300, seed: 20261201 } },
);

// notification.delivery.accept, before: no parent run, or a cohort that is not open or delivers another message or
// generation, records a no-op. The decider refuses exactly there.
it.prop(
  "AcceptNotificationDelivery refuses where the old delivery check recorded a no-op",
  {
    present: Schema.Boolean,
    status: Schema.Literals(RUN_STATES),
    cohort: Schema.Boolean,
    disposition: Schema.Literals(["open", "stopped", "disposed"]),
    delivery: Schema.Literals(["this", "other", "none"]),
    generation: Schema.Literals([1, 2]),
    claimed: Schema.UndefinedOr(Schema.Literals([1, 2])),
  },
  (fields) => {
    const delivery =
      fields.delivery === "none"
        ? null
        : {
            generation: fields.generation,
            messageId: fields.delivery === "this" ? "message:m" : "message:other",
            taskIds: [],
          };
    const run = fields.present
      ? ({
          id: "run:parent",
          status: fields.status,
          ...(fields.cohort
            ? {
                delegatedCompletion: {
                  disposition: fields.disposition,
                  nextGeneration: 3,
                  delivery,
                },
              }
            : {}),
        } as never)
      : undefined;
    const oldNoOp =
      !fields.present ||
      !fields.cohort ||
      fields.disposition !== "open" ||
      delivery == null ||
      delivery.messageId !== "message:m" ||
      delivery.generation !== fields.claimed;
    const decision = Ontology.decideAcceptNotificationDelivery(run, {
      messageId: "message:m" as never,
      generation: fields.claimed,
    });
    return (decision._tag === "Refused") === oldNoOp;
  },
  { arbitrary: { runs: 300, seed: 20261201 } },
);

// checkpoint.rollback, before (the checkpoint's part, after the provider thread and capability checks): not found,
// not ready, its scope not on record, then a scope other than the one the user chose.
it.prop(
  "RollBackToCheckpoint refuses where the old checkpoint checks refused, with their messages",
  {
    present: Schema.Boolean,
    status: Schema.Literals(Ontology.CheckpointStatusStates),
    scopeRecorded: Schema.Boolean,
    scope: Schema.Literals(["scope:a", "scope:b"]),
  },
  (fields) => {
    const checkpoint = fields.present
      ? ({
          id: "checkpoint:c",
          threadId: "thread:t",
          runId: null,
          status: fields.status,
          scopeId: fields.scope,
        } as never)
      : undefined;
    const old = !fields.present
      ? "Checkpoint checkpoint:c was not found."
      : fields.status !== "ready"
        ? `Checkpoint checkpoint:c is ${fields.status} and cannot be restored.`
        : !fields.scopeRecorded
          ? `Checkpoint scope ${fields.scope} was not found.`
          : fields.scope !== "scope:a"
            ? `Checkpoint checkpoint:c belongs to scope ${fields.scope}, not scope:a.`
            : undefined;
    const decision = Ontology.decideRollBackToCheckpoint(checkpoint, {
      checkpointId: "checkpoint:c" as never,
      scopeId: "scope:a" as never,
      scopeRecorded: fields.scopeRecorded,
    });
    return message(decision) === old;
  },
  { arbitrary: { runs: 300, seed: 20261201 } },
);

// message.dispatch, before: a provider-native subagent thread is read-only; then a manual continue resumes only the
// latest run, interrupted or failed on a usage limit, started at once, on an open thread with no pending request.
it.prop(
  "DispatchMessage refuses where the old read-only and manual continuation guards refused, with their causes",
  {
    native: Schema.Boolean,
    manual: Schema.Boolean,
    mode: Schema.Literals(["start_immediately", "queue_after_active", "steer"]),
    status: Schema.UndefinedOr(Schema.Literals(RUN_STATES)),
    usageLimited: Schema.Boolean,
    latest: Schema.Boolean,
    threadOpen: Schema.Boolean,
    pendingRequest: Schema.Boolean,
  },
  (fields) => {
    const resumeFrom = fields.manual
      ? {
          status: fields.status,
          usageLimited: fields.usageLimited,
          latest: fields.status !== undefined && fields.latest,
          threadOpen: fields.threadOpen,
          pendingRequest: fields.pendingRequest,
        }
      : undefined;
    const old = fields.native
      ? "ReadOnlyThread"
      : fields.manual &&
          (fields.mode !== "start_immediately" ||
            fields.status === undefined ||
            (fields.status !== "interrupted" &&
              !(fields.status === "failed" && fields.usageLimited)) ||
            !fields.latest ||
            !fields.threadOpen ||
            fields.pendingRequest)
        ? "CannotResume"
        : undefined;
    const decision = Ontology.decideDispatchMessage(undefined, {
      dispatchMode: { type: fields.mode },
      nativeSubagentThread: fields.native,
      resumeFrom,
    });
    const cause = decision._tag === "Refused" ? decision.cause : undefined;
    return (
      cause === old &&
      (cause !== "CannotResume" ||
        message(decision) === "This thread can no longer be resumed from that run.")
    );
  },
  { arbitrary: { runs: 300, seed: 20261201 } },
);

// thread.background-work.settle, before: with a subagent, skip one that is not provider-native, not active, or started
// after the Stop; without one, skip when no run is found or an active run moved to another attempt.
it.prop(
  "SettleBackgroundWork refuses where the old settle guards skipped",
  {
    presence: Schema.Literals(PRESENCE),
    withSubagent: Schema.Boolean,
    origin: Schema.UndefinedOr(Schema.Literals(["provider_native", "app_owned"])),
    subagentStatus: Schema.UndefinedOr(Schema.Literals(SUBAGENT_STATES)),
    startedAfterStop: Schema.Boolean,
    run: Schema.Boolean,
    runStatus: Schema.Literals(RUN_STATES),
    onStoppedAttempt: Schema.Boolean,
  },
  (fields) => {
    const oldSkips = fields.withSubagent
      ? fields.origin !== "provider_native" ||
        !["pending", "running", "waiting"].includes(fields.subagentStatus ?? "") ||
        fields.startedAfterStop
      : !fields.run ||
        (["preparing", "starting", "running"].includes(fields.runStatus) &&
          !fields.onStoppedAttempt);
    const decision = Ontology.decideSettleBackgroundWork(
      thread({ ...fields, settledOverride: null, updatedAt: 1_000 }),
      {
        subagent: fields.withSubagent
          ? {
              origin: fields.origin,
              status: fields.subagentStatus,
              startedAfterStop: fields.startedAfterStop,
            }
          : undefined,
        stoppedRun: fields.run
          ? { status: fields.runStatus, onStoppedAttempt: fields.onStoppedAttempt }
          : undefined,
      },
    );
    return (decision._tag === "Refused") === oldSkips;
  },
  { arbitrary: { runs: 300, seed: 20261201 } },
);
