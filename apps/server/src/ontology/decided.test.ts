import { assert, it } from "@effect/vitest";
import { Effect, Exit, Schema } from "effect";

import { checkpointedRun, movedRun } from "./decided.vibe";
import * as Ontology from "./t3code.onto.vibe";

const STATES = Ontology.RunStatusStates;
const REPORTED = [
  "BeginRun",
  "AwaitRun",
  "ResumeRun",
  "ReopenRun",
  "CompleteRun",
  "FailRun",
  "InterruptRun",
  "CancelRun",
];
const run = (status: string) => ({ id: "run:1", status, checkpointId: null }) as never as Ontology.Run;
const envelope = { threadId: "thread:1", occurredAt: "now" };

// Any pair of run states: a computed move builds run.updated with the server's payload exactly when the
// lifecycle declares it and one of the reported actions makes it, or it keeps the state; it dies otherwise.
it.prop(
  "movedRun builds a run.updated only for a move a reported action declares",
  { from: Schema.Literals(STATES), to: Schema.Literals(STATES) },
  ({ from, to }) => {
    const payload = { ...run(from), status: to } as Ontology.Run;
    const exit = Effect.runSyncExit(movedRun(run(from), payload, envelope));
    const step = Ontology.RunStatusStep(run(from), to);
    const declared = from === to || (step._tag === "Declared" && REPORTED.includes(step.action));
    if (!declared) return Exit.isFailure(exit);
    return (
      Exit.isSuccess(exit)
      && exit.value.type === "run.updated"
      && exit.value.payload === payload
      && exit.value.threadId === "thread:1"
    );
  },
  { arbitrary: { runs: 300, seed: 20261201 } },
);

it("the provider turn start and terminal moves are declared", () => {
  for (const [from, to] of [
    ["starting", "running"],
    ["starting", "completed"],
    ["starting", "failed"],
    ["running", "waiting"],
    ["running", "failed"],
    ["running", "interrupted"],
    ["running", "cancelled"],
  ] as const) {
    const exit = Effect.runSyncExit(movedRun(run(from), { ...run(from), status: to }, envelope));
    assert.ok(Exit.isSuccess(exit), `${from} -> ${to}`);
  }
});

it("a checkpoint completes a waiting run and leaves a stopped run stopped", () => {
  const capture = (status: string, stopped: boolean) =>
    Effect.runSyncExit(
      checkpointedRun({
        run: run(status),
        stopped,
        checkpointId: "checkpoint:1" as never,
        capturedAt: "at" as never,
        envelope,
      }),
    );
  const completed = capture("waiting", false);
  assert.ok(Exit.isSuccess(completed));
  assert.deepStrictEqual(Exit.isSuccess(completed) && completed.value.payload, {
    ...run("waiting"),
    status: "completed",
    completedAt: "at",
    checkpointId: "checkpoint:1",
  } as never);
  for (const status of ["interrupted", "cancelled"]) {
    const kept = capture(status, true);
    assert.ok(Exit.isSuccess(kept) && kept.value.payload.status === status);
    assert.ok(Exit.isSuccess(kept) && kept.value.payload.checkpointId === "checkpoint:1");
  }
  // A queued run cannot complete: the lifecycle declares no such move, and the server dies with the message.
  assert.ok(Exit.isFailure(capture("queued", false)));
});
