import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { lower, Onto } from "@t3tools/onto";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import * as TaskOntology from "./scheduledTasks.onto.vibe";

it.effect("scheduledTasks.onto.vibe is exactly what scheduledTasks.onto lowers to", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const source = yield* fs.readFileString(`${import.meta.dirname}/scheduledTasks.onto`);
    const lowered = yield* lower(source);
    assert.strictEqual(
      lowered.code,
      yield* fs.readFileString(`${import.meta.dirname}/scheduledTasks.onto.vibe`),
    );
  }).pipe(Effect.provide(NodeServices.layer)),
);

it("a user pauses an active task and resumes a paused one; a webhook caller only delivers", () => {
  const names = (state: string, actor: string) =>
    Onto.validActions(TaskOntology.ontology, "ScheduledTask", state, actor).map(
      (action) => action.name,
    );
  assert.deepStrictEqual(names("active", "user"), ["PauseScheduledTask"]);
  assert.deepStrictEqual(names("paused", "user"), ["ResumeScheduledTask"]);
  assert.deepStrictEqual(names("active", "system"), ["RunDueScheduledTask"]);
  assert.deepStrictEqual(TaskOntology.webhookRole.may, ["DeliverScheduledWebhook"]);
});

const NOW = Date.parse("2026-12-01T12:00:00.000Z");
const iso = (ms: number) => DateTime.formatIso(DateTime.makeUnsafe(ms));
type Task = Parameters<typeof TaskOntology.decideRunDueScheduledTask>[0] & {};
const task = (fields: {
  readonly enabled: boolean;
  readonly createdAt: string;
  readonly nextRunAt: string | null;
  readonly type: string;
}) =>
  ({
    id: "task-1",
    enabled: fields.enabled,
    createdAt: fields.createdAt,
    nextRunAt: fields.nextRunAt,
    schedule: { type: fields.type },
  }) as unknown as Task;

const NEXT_RUN = Schema.Literals(["none", "garbage", "past", "now", "future"]);
const nextRunAt = (kind: typeof NEXT_RUN.Type) =>
  kind === "none"
    ? null
    : kind === "garbage"
      ? "not a date"
      : iso(NOW + (kind === "past" ? -1 : kind === "now" ? 0 : 1));

it.prop(
  "a scheduled run is refused exactly when the hand-written due check skipped it",
  { enabled: Schema.Boolean, next: NEXT_RUN },
  ({ enabled, next }) => {
    const active = task({
      enabled,
      createdAt: iso(NOW - 10),
      nextRunAt: nextRunAt(next),
      type: "interval",
    });
    // ScheduledTaskService.runTask, before scheduledTasks.onto declared it.
    const parsed = active.nextRunAt === null ? Option.none() : DateTime.make(active.nextRunAt);
    const skipped =
      !active.enabled || Option.isNone(parsed) || DateTime.toEpochMillis(parsed.value) > NOW;
    assert.strictEqual(
      TaskOntology.decideRunDueScheduledTask(active, { now: NOW })._tag === "Refused",
      skipped,
    );
  },
  { arbitrary: { runs: 200, seed: 20261201 } },
);

it.prop(
  "a queued webhook delivery is skipped with the same reason the hand-written check gave",
  {
    enabled: Schema.Boolean,
    sameCreation: Schema.Boolean,
    type: Schema.Literals(["webhook", "interval", "fixed-time"]),
  },
  ({ enabled, sameCreation, type }) => {
    const queuedCreatedAt = iso(NOW - 10);
    const active = task({
      enabled,
      createdAt: sameCreation ? queuedCreatedAt : iso(NOW - 5),
      nextRunAt: null,
      type,
    });
    const expected =
      active.createdAt !== queuedCreatedAt
        ? "The task was replaced before this delivery ran."
        : active.schedule.type !== "webhook"
          ? "The task's trigger changed before this delivery ran."
          : !active.enabled
            ? "The task was paused before this delivery ran."
            : null;
    const decision = TaskOntology.decideDeliverScheduledWebhook(active, { queuedCreatedAt });
    assert.strictEqual(decision._tag === "Refused" ? decision.message : null, expected);
  },
  { arbitrary: { runs: 200, seed: 20261201 } },
);

it("pausing a paused task or resuming an active one is refused, so setEnabled treats it as a no-op", () => {
  const paused = task({ enabled: false, createdAt: iso(NOW), nextRunAt: null, type: "interval" });
  const active = task({ enabled: true, createdAt: iso(NOW), nextRunAt: null, type: "interval" });
  assert.deepInclude(TaskOntology.decidePauseScheduledTask(paused, {}), { cause: "InvalidState" });
  assert.deepInclude(TaskOntology.decideResumeScheduledTask(active, {}), { cause: "InvalidState" });
  assert.deepInclude(TaskOntology.decidePauseScheduledTask(active, {}), {
    _tag: "Allowed",
    targets: ["paused"],
  });
  assert.deepInclude(TaskOntology.decideResumeScheduledTask(paused, {}), {
    _tag: "Allowed",
    targets: ["active"],
  });
});

it("a task links to its project and, when it posts to one, its thread", () => {
  const projects = [{ id: "project-1" }, { id: "project-2" }] as unknown as Parameters<
    typeof TaskOntology.projectOfScheduledTask
  >[1];
  const threads = [{ id: "thread-1" }] as unknown as Parameters<
    typeof TaskOntology.threadOfScheduledTask
  >[1];
  const posting = { id: "task-1", projectId: "project-2", threadId: "thread-1" } as unknown as Task;
  const fresh = { id: "task-2", projectId: "project-2", threadId: null } as unknown as Task;
  assert.strictEqual(TaskOntology.projectOfScheduledTask(posting, projects)?.id, "project-2");
  assert.strictEqual(TaskOntology.threadOfScheduledTask(posting, threads)?.id, "thread-1");
  assert.strictEqual(TaskOntology.threadOfScheduledTask(fresh, threads), undefined);
  assert.deepStrictEqual(
    TaskOntology.scheduledTasksOfProject([...projects][1]!, [posting, fresh]).map(
      (task) => task.id,
    ),
    ["task-1", "task-2"],
  );
});
