---
name: onto
description: Read and write onto ontologies (.onto files), a Vibe superset that declares a domain's objects, links, lifecycles and actions and lowers them to typed Vibe. Use for any .onto file, for apps/server/src/ontology/t3code.onto, and before adding a state, an action or a command guard to T3 Code's orchestrator.
---

# onto

onto is Vibe plus seven declaration forms. A `.onto` file says what exists in a domain (objects), how the things relate (links), what states they move through (lifecycles), what may change them and who may do it (actions), what is computed from them (derive), and what is recorded when something happens (events). The compiler lowers each form to typed Vibe on the same lines. Everything else in the file is ordinary Vibe; read the Vibe skill before writing any.

In T3 Code the ontology is `apps/server/src/ontology/t3code.onto`. Its lowered module, `t3code.onto.vibe`, is generated in place by every script that reads sources and ignored by git: never edit or commit it. The server imports it as `Ontology`.

Provider adapters are declared in `apps/server/src/provider/providers.onto` (`translate` and `provider`, see `docs/language.md`): one line per adapter event says what it does to the ontology, and each provider lists the events it sends. A new adapter event does not compile until it has a line there.

## Before you change server behavior, ask the ontology

```sh
O="node --import vibelang/register packages/onto/src/cli/Main.vibe"   # from the repository root
F=apps/server/src/ontology/t3code.onto
$O check $F                                  # is it sound? counts of everything
$O explain $F RuntimeRequest                 # one object, action, lifecycle, link or derived value, in sentences
$O can $F RespondToRuntimeRequest resolved   # is this action valid in this state? exit 2 when not
$O describe $F                               # the whole ontology as JSON
$O doc $F                                    # the whole ontology as Markdown tables
$O graph $F --out packages/onto/docs/t3code-ontology.svg
$O compile --all                             # lowers every .onto file in place (scripts do this for you)
$O fmt --all                                 # formats the declaration forms; --check only reports
$O run -- vibelang --noEmit                  # any tool, with its reports rewritten to the .onto file and line
```

At run time the same facts are in `Ontology.ontology` (type `Onto.Description`). `Onto.validActions(Ontology.ontology, "Run", "queued", "user")` lists what a user may do to a queued run.

## The forms

```onto
shape InThread {
  threadId: ThreadId
}

object Run backed by OrchestrationV2Run is InThread {
  key id: RunId                      // a key, several (composite) or `singleton`
  threadId: ThreadId                 // name: Type, checked against the backing type
  status: "queued" | "running" | "completed"
  note?: string | undefined          // optional property
}

link RunThread {
  from Run many                      // one | many
  to Thread one                      // always one: `via` holds one key
  via threadId                       // property of `from` that holds the key of `to`
  forward thread "runs in"           // helper threadOfRun, read "Run runs in Thread"
  reverse runs "has"                 // helper runsOfThread, read "Thread has Runs"
}

lifecycle RunStatus of Run.status {  // a property, or a `derive` on the object
  states queued, running, completed
  initial queued
  terminal completed
  new -> queued by DispatchMessage                 // the action that creates the object
  queued -> running by StartQueuedRun
  running -> completed by CompleteRun when "the provider finished"
  stay queued by EditQueuedRun                     // valid here, does not move it
}

action CancelQueuedRun on Run {
  by user                            // user | provider | system, comma separated
  command "queued-run.cancel"        // the wire command, when there is one
  input runId: RunId
  missing says `Run ${input.runId} is not queued.`     // message when the object is not there
  invalid says `Run ${input.runId} is not queued.`     // message when the state is wrong
  refuse Held when it.queueHeld === true says "The queue is held."
  sets status, completedAt           // must be properties of the object
  emits "run.updated"
}

derive isBlocking on Run: boolean = it.status === "running"

event RunUpdated "run.updated" in OrchestrationV2DomainEvent carries Run   // one line; `carries` when the payload is that object
```

Two one-line forms for the server's other areas (each area keeps its own `<area>.onto` next to its code):

```onto
use Project, Thread from "../ontology/t3code.onto"   // link to another file's objects; lowers to a type import
role guest "someone a thread's owner invited"        // an actor beyond user, provider and system; `by guest`
```

Rules of the syntax: a declaration starts at the start of a line; one statement per line; the body ends at a line that is only `}` (`derive` and `event` are one line); `it` is the object and `input` is the action's input inside expressions; types and expressions are Vibe.

Three contract forms declare what crosses the wire (`docs/language.md`, "Contract forms"). They are the source of the schema, not a check against one:

```onto
wire Checkpoint {
  id: CheckpointId                   // a schema in scope
  runId: RunId | null                // Schema.NullOr
  status: "ready" | "missing"        // Schema.Literals
  note?: string :: maxLength 200     // optional, with schema detail after `::`
}

message CheckpointCaptured in DomainEvent over EventBase {
  type "checkpoint.captured"         // the wire `type` values this member covers
  carries Checkpoint                 // its `payload`; or declare fields instead
}

api Orchestration over websocket {
  to owner, guest
  stream "orchestration.subscribe" of DomainEvent
}
```

## Screens: what an app offers

`screen` (in `src/forms/web/`) says which objects one screen shows and which actions it offers. The web app's screens are `apps/web/src/ontology/web.onto`, compiled against the server ontology:

```sh
$O check apps/web/src/ontology/web.onto --with $F
$O compile apps/web/src/ontology/web.onto --with $F     # writes web.onto.vibe; never edit it
$O compile $F --out apps/web/src/ontology/t3code.onto.vibe   # the web's copy of the lowered ontology
```

```onto
screen QueuedRuns {
  shows Run
  offers StartQueuedRun, EditQueuedRun, CancelQueuedRun
  omits RetryPreparedRun "why this app leaves it out"   // only when it really does
}
```

A screen that offers an undeclared action does not compile, and neither does a user action that no screen offers or omits. In a component, ask the screen: `offer(Web.QueuedRuns.decide.CancelQueuedRun(run, { runId: run.id }))` gives `{ enabled, reason, cause }` (`offer` is from `@t3tools/onto/web`). Do not write `run.status === "queued"` in a component or a hook to enable, hide or submit an action. When you add a user action to the ontology, add it to a screen in `web.onto` and recompile both lowered files in `apps/web/src/ontology/`; `web.onto.test.ts` fails until they match.

## What you get to call

- `Ontology.Run`: the object's type. `Ontology.RunStatus`: the union of its states. `Ontology.RunStatusStates`: the same as a tuple.
- `Ontology.threadOfRun(run, threads)`, `Ontology.runsOfThread(thread, runs)`: link traversal.
- `Ontology.decideCancelQueuedRun(run, input)`: returns `{ _tag: "Allowed", object, from, targets, sets, emits }` or `{ _tag: "Refused", cause, message }`. `cause` is a closed union (`"Missing" | "InvalidState" | "Held"`); `match` on it without a default.
- `Ontology.emitCancelQueuedRun(allowed, change, envelope)`: builds the action's event. It needs the `Allowed` decision, `change.status` can only be a state the action moves to, and `change` can only hold properties the action `sets`. An action gets one when it `emits` an event that `carries` its object.
- `Ontology.decideThreadCommand(thread, command)`: one decider for every command on an object, chosen by `command.type`. A command no action declares does not type-check. `allowed.builds` is the type of the event to emit.
- `Ontology.RunStatusStep(run, to)`: for a state change that is reported and not asked for (a provider says the session stopped). Returns `Declared` with the action, or `Undeclared` with a message naming the declared moves.
- `Ontology.RunStatusMoves(state)`, `Ontology.RunStatusIsTerminal(state)`.
- `Ontology.isBlocking(run)`: derived values are plain functions.

Use the decider in the orchestrator instead of writing a guard:

```ts
const queued = Ontology.decideCancelQueuedRun(
  projection.runs.find((run) => run.id === command.runId),
  command,
);
if (queued._tag === "Refused") {
  return (
    yield *
    new OrchestratorDispatchError({
      commandId: command.commandId,
      commandType: command.type,
      cause: queued.message,
    })
  );
}
const queuedRun = queued.object;
// … later, the event comes from the decision too:
yield *
  emitEvent(
    Ontology.emitCancelQueuedRun(
      queued,
      { status: "cancelled", queuePosition: null, completedAt: now },
      {
        threadId: command.threadId,
        runId: queuedRun.id,
        providerInstanceId: queuedRun.providerInstanceId,
        occurredAt: now,
      },
    ),
  );
```

Every event the server stores is also checked against the lifecycles (`apps/server/src/ontology/audit.vibe`, called from `EventStore.vibe`). A state change no lifecycle declares is logged as `ontology: undeclared move` with the declared choices. When you see that warning, the ontology is missing a move: add it, with a `when` that says why it happens.

## Storage and projections

`storage <Object> in <table> { column <property> <SQLTYPE> [null] [as <column>] … }` says where an object is kept; every property needs one column and `null` must match the property's type. It lowers to `<Object>Table` (the shape the migrations must build, checked by `apps/server/src/persistence/persistence.onto.test.ts`) and `insert`/`upsert`/`insert…IfAbsent`/`find`/`delete<Object>(sql, …)`. Repositories call those instead of repeating the column list. `projection <Name> of <ReadModel> from <Event> { touch = …; on "type", … = … }` says how events fold into a read model and lowers to `apply<Name>(it, event)`, an exhaustive switch: a new event type does not compile until a line handles it. Both are in `docs/language.md`.

## How to make a change

1. **Add a state.** Add it to the object's property type and to `states`, then add the move that reaches it. `onto check` tells you if nothing reaches it. `onto compile`, then type-check the server: `Onto.Exact` fails until the contract in `@t3tools/contracts` has the same state, and every `match` on the state without a default fails until it handles the new one.
2. **Add an action.** Declare `action`, give it `by`, then add its move to the lifecycle. Without the move, `onto check` refuses it and names the lifecycles it could join. Call `Ontology.decide<Name>` where the command is handled, and `Ontology.emit<Name>` where its event is built.
   2a. **Add a command.** Give the action `command "the.type"`. `decide<Object>Command` picks it up. The orchestrator's call stops compiling when the server accepts a command type that no action declares.
   2b. **Change what an action sets.** Add the property to `sets`. Until you do, the `emit<Name>` call that sets it does not compile (`'completedAt' does not exist in type …`).
3. **Add a refusal.** Add one `refuse Cause when … says …` line. Every `match` on that action's `cause` stops compiling until it handles the new cause.
4. **Add an object or a link.** Declare the object `backed by` its contract type with one `key`. Declare the link with `via` naming the property that holds the other object's key.
5. Always finish with `onto check`, `onto compile`, the package tests (`cd packages/onto && vp test run`) and the server type-check.

## Modeling rules

- A value with no identity is a property. A value that is another object's key is a link. A thing with its own key, facts and future references is an object.
- Split two object types when their lifecycles differ. Merge them when only the source format differs.
- State changes only through actions. Every action says who may run it; the lifecycle says when.
- Do not store what can be derived. Use `derive`.
- When a relationship has its own status, dates or owner, make it an object with a link to each end.
- Use the domain's own nouns. No `Item`, no `Record`, no `relates_to`.

## Don'ts

- Do not edit or commit `*.onto.vibe`. Change the `.onto` file; the type-check, the tests, the linters and the dev server lower it themselves (`docs/language.md`, Tooling).
- Do not hand-write a status guard in the orchestrator for something the ontology declares. Call the decider.
- Do not write `type: "run.updated"` and a spread payload by hand for an action that has `emit<Name>`. Call it.
- Do not silence an `ontology: undeclared move` warning. Declare the move.
- Do not add a `default` arm to a `match` on a lifecycle state or a refusal cause: it hides the next missing case.
- Do not weaken a compile error from `Onto.Property` or `Onto.Exact` with a cast. Fix the ontology or the contract so they agree.
