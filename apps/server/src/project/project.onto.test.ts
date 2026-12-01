import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { lower, Onto } from "@t3tools/onto";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schema from "effect/Schema";

import * as ProjectOntology from "./project.onto.vibe";

it.effect("project.onto.vibe is exactly what project.onto lowers to", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const source = yield* fs.readFileString(`${import.meta.dirname}/project.onto`);
    const lowered = yield* lower(source);
    assert.strictEqual(
      lowered.code,
      yield* fs.readFileString(`${import.meta.dirname}/project.onto.vibe`),
    );
  }).pipe(Effect.provide(NodeServices.layer)),
);

it("a failed or cancelled clone may be retried; threads start only in a finished one", () => {
  const names = (state: string) =>
    Onto.validActions(ProjectOntology.ontology, "ProjectClone", state, "user").map(
      (action) => action.name,
    );
  assert.deepStrictEqual(names("running"), ["CancelProjectClone"]);
  assert.deepStrictEqual(names("failed"), ["RetryProjectClone"]);
  assert.deepStrictEqual(names("cancelled"), ["RetryProjectClone"]);
  assert.deepStrictEqual(names("done"), ["WorkInClonedProject"]);
});

const PHASE = Schema.Literals(["running", "done", "failed", "cancelled"]);
type Clone = Parameters<typeof ProjectOntology.decideCancelProjectClone>[0] & {};
type Setup = Parameters<typeof ProjectOntology.decideCancelWorktreeSetup>[0] & {};

it.prop(
  "cancel, retry and thread starts are refused exactly where the hand-written tracker checks refused them",
  { present: Schema.Boolean, phase: PHASE, hasFiber: Schema.Boolean },
  ({ present, phase, hasFiber }) => {
    const clone = present ? ({ projectId: "project-1", phase } as unknown as Clone) : undefined;
    const setup = present ? ({ threadId: "thread-1", phase } as unknown as Setup) : undefined;
    // ProjectCloneTracker.cancel and WorktreeSetupTracker.cancel, before project.onto declared them.
    const cancelRefused = !present || phase !== "running" || !hasFiber;
    assert.strictEqual(
      ProjectOntology.decideCancelProjectClone(clone, { cancellable: hasFiber })._tag === "Refused",
      cancelRefused,
    );
    assert.strictEqual(
      ProjectOntology.decideCancelWorktreeSetup(setup, { cancellable: hasFiber })._tag ===
        "Refused",
      cancelRefused,
    );
    // ProjectCloneTracker.retry.
    assert.strictEqual(
      ProjectOntology.decideRetryProjectClone(clone, {})._tag === "Refused",
      !present || (phase !== "failed" && phase !== "cancelled"),
    );
    // ProjectCloneTracker.rejectCommandsDuringClone: no clone, or a finished one, lets threads start.
    const expected =
      !present || phase === "done"
        ? null
        : phase === "running"
          ? "The repository is still being cloned."
          : "The repository was not cloned. Retry the clone first.";
    const working = ProjectOntology.decideWorkInClonedProject(clone, {});
    assert.strictEqual(
      working._tag === "Allowed" || working.cause === "Missing" ? null : working.message,
      expected,
    );
  },
  { arbitrary: { runs: 200, seed: 20261201 } },
);

it("a clone fills one project and a worktree setup prepares one thread", () => {
  const clone = { projectId: "project-1", phase: "running" } as unknown as Clone;
  const setup = { threadId: "thread-1", phase: "running" } as unknown as Setup;
  const projects = [{ id: "project-1" }] as unknown as Parameters<
    typeof ProjectOntology.projectOfProjectClone
  >[1];
  const threads = [{ id: "thread-1" }] as unknown as Parameters<
    typeof ProjectOntology.threadOfWorktreeSetup
  >[1];
  assert.strictEqual(ProjectOntology.projectOfProjectClone(clone, projects)?.id, "project-1");
  assert.strictEqual(ProjectOntology.cloneOfProject([...projects][0]!, [clone]), clone);
  assert.strictEqual(ProjectOntology.worktreeSetupOfThread([...threads][0]!, [setup]), setup);
});
