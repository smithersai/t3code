import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import type { OrchestrationV2ServerCommand } from "@t3tools/contracts";
import { lower, Onto } from "@t3tools/onto";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import { makeAudit } from "./audit.vibe";
import * as Ontology from "./t3code.onto.vibe";

// Every command the server accepts is an action in the ontology, and the ontology declares no
// command the server does not accept. This line stops compiling when the two drift apart.
type DeclaredCommand =
  | Ontology.ThreadCommand["type"]
  | Ontology.RunCommand["type"]
  | Ontology.RuntimeRequestCommand["type"]
  | Ontology.SubagentCommand["type"]
  | Ontology.ProviderSessionCommand["type"]
  | Ontology.CheckpointCommand["type"];
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
const everyCommandIsAnAction: Same<OrchestrationV2ServerCommand["type"], DeclaredCommand> = true;

it.effect("t3code.onto.vibe is exactly what t3code.onto lowers to", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const source = yield* fs.readFileString(`${import.meta.dirname}/t3code.onto`);
    const lowered = yield* lower(source);
    assert.strictEqual(
      lowered.code,
      yield* fs.readFileString(`${import.meta.dirname}/t3code.onto.vibe`),
    );
  }).pipe(Effect.provide(NodeServices.layer)),
);

it("the lowered ontology says what a user may do to a pending request", () => {
  assert.deepStrictEqual(
    Onto.validActions(Ontology.ontology, "RuntimeRequest", "pending", "user").map(
      (action) => action.name,
    ),
    ["RespondToRuntimeRequest", "DismissUserInput"],
  );
  assert.deepStrictEqual(
    Onto.validActions(Ontology.ontology, "RuntimeRequest", "resolved", "user"),
    [],
  );
});

it("a decider refuses a missing object with the server's own message", () => {
  const decision = Ontology.decideCancelQueuedRun(undefined, { runId: "run-1" as never });
  assert.deepStrictEqual(decision, {
    _tag: "Refused",
    action: "CancelQueuedRun",
    cause: "Missing",
    message: "Run run-1 is not queued.",
  });
});

it("declares each of the server's commands once", () => {
  assert.strictEqual(everyCommandIsAnAction, true);
  const commands = Ontology.ontology.actions.flatMap((action) =>
    action.command === null ? [] : [action.command],
  );
  assert.strictEqual(commands.length, 67);
  assert.strictEqual(new Set(commands).size, 67);
});

it("one decider answers for every thread command, with the server's own messages", () => {
  const thread = (overrides: object) =>
    ({ id: "thread-1", archivedAt: null, deletedAt: null, pinnedAt: null, ...overrides }) as never;
  const input = { threadId: "thread-1" as never };
  assert.strictEqual(
    Ontology.decideThreadCommand(thread({}), { type: "thread.pin", ...input })._tag,
    "Allowed",
  );
  const archived = Ontology.decideThreadCommand(thread({ archivedAt: "then" }), {
    type: "thread.pin",
    ...input,
  });
  assert.strictEqual(
    archived._tag === "Refused" && archived.message,
    "Thread thread-1 is archived.",
  );
  // Archived threads may still be renamed; deleted ones may not.
  assert.strictEqual(
    Ontology.decideThreadCommand(thread({ archivedAt: "then" }), {
      type: "thread.metadata.update",
      ...input,
    })._tag,
    "Allowed",
  );
  const deleted = Ontology.decideThreadCommand(thread({ deletedAt: "then" }), {
    type: "thread.metadata.update",
    ...input,
  });
  assert.strictEqual(deleted._tag === "Refused" && deleted.message, "Thread thread-1 is deleted.");
  const unpinned = Ontology.decideThreadCommand(thread({}), {
    type: "thread.pin.reorder",
    ...input,
  });
  assert.strictEqual(unpinned._tag === "Refused" && unpinned.cause, "NotPinned");
});

it("an allowed decision names the event it builds, and only it can build it", () => {
  const run = { id: "run-1", status: "queued", completedAt: null } as never;
  const decision = Ontology.decideCancelQueuedRun(run, { runId: "run-1" as never });
  assert.strictEqual(decision._tag, "Allowed");
  if (decision._tag !== "Allowed") return;
  assert.strictEqual(decision.builds, "run.updated");
  const built: unknown = Ontology.emitCancelQueuedRun(
    decision,
    { status: "cancelled", queuePosition: null },
    { at: 1 },
  );
  assert.deepStrictEqual(built, {
    at: 1,
    type: "run.updated",
    payload: { id: "run-1", status: "cancelled", completedAt: null, queuePosition: null },
  });
});

it("the step table names the action for a reported move, and the choices when there is none", () => {
  const run = (status: string) => ({ id: "run-1", status }) as never;
  const finished = Ontology.RunStatusStep(run("running"), "completed");
  assert.strictEqual(finished._tag === "Declared" && finished.action, "CompleteRun");
  const undone = Ontology.RunStatusStep(run("rolled_back"), "running");
  assert.strictEqual(undone._tag, "Undeclared");
  assert.ok(
    undone._tag === "Undeclared" &&
      undone.message.startsWith(
        "Run has no declared move from rolled_back to running. From rolled_back: rolled_back by ",
      ),
  );
  assert.strictEqual(Ontology.RunStatusStep(undefined, "starting")._tag, "Declared");
});

it("the audit reports a stored move no lifecycle declares, and only that", () => {
  const audit = makeAudit();
  const event = (type: string, status: string) =>
    ({ type, payload: { id: "session-1", status } }) as never;
  // The first sighting of an object is not judged: the audit does not know where it was.
  assert.deepStrictEqual(audit.observe([event("provider-session.updated", "ready")]), []);
  assert.deepStrictEqual(audit.observe([event("provider-session.updated", "running")]), []);
  assert.deepStrictEqual(audit.observe([event("provider-session.updated", "running")]), []);
  const found = audit.observe([event("provider-session.updated", "starting")]);
  assert.strictEqual(found.length, 1);
  assert.strictEqual(found[0]?.object, "ProviderSession");
  assert.strictEqual(found[0]?.from, "running");
  assert.strictEqual(found[0]?.to, "starting");
  assert.ok(
    found[0]?.message.startsWith(
      "ProviderSession has no declared move from running to starting. From running: ",
    ),
  );
  // A run that is created is judged from `new`.
  const created = { type: "run.created", payload: { id: "run-1", status: "starting" } } as never;
  assert.deepStrictEqual(audit.observe([created]), []);
});

it("the audit forgets the oldest object when it is full, so a long-running server stays bounded", () => {
  const audit = makeAudit(2);
  const event = (id: string, status: string) =>
    ({ type: "provider-session.updated", payload: { id, status } }) as never;
  audit.observe([event("a", "running"), event("b", "running"), event("c", "running")]);
  // `a` was forgotten, so this is a first sighting again and is not judged.
  assert.deepStrictEqual(audit.observe([event("a", "starting")]), []);
  // `c` is still remembered.
  assert.strictEqual(audit.observe([event("c", "starting")]).length, 1);
});
