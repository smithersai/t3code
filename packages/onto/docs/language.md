# The onto language

onto is a superset of [Vibe](https://vibelang.sh). A `.onto` file is a Vibe module plus eighteen declaration forms for a domain's ontology. The compiler (`src/compiler/` and `src/forms/`, written in Vibe) lowers each form to typed Vibe on the lines the form occupied and leaves every other line alone. `vibelang` then type-checks the result.

The model is Palantir's ontology: object types with properties and a key, link types read in both directions, action types that are the only way state changes and that say who may run them and when, functions for derived values, and interfaces for shared shapes. onto adds the edges of an application to the same file type: what crosses the wire, where objects are stored, what a provider sends, and what a screen offers.

T3 Code's shared ontology is `packages/contracts/src/ontology/t3code.onto`. Every package imports its lowered module as `@t3tools/contracts/ontology`.

## Grammar

```
file        := (declaration | vibe-line)*
declaration := object | shape | link | lifecycle | action | derive | event
             | role | use | variant
             | wire | message | api
             | storage | projection
             | translate | provider
             | screen

# Core
object      := "object" Name ("backed by" Type)? ("is" Name ("," Name)*)? "{" "singleton"? property* "}"
shape       := "shape" Name "{" property* "}"
property    := "key"? name "?"? ":" Type

link        := "link" Name "{" link-line* "}"
link-line   := ("from" | "to") Name ("one" | "many")
             | "via" path
             | ("forward" | "reverse") name string

lifecycle   := "lifecycle" Name "of" Name "." name "{" life-line* "}"
life-line   := ("states" | "initial" | "terminal") state ("," state)*
             | (state | "new") "->" state "by" Name ("when" string)?
             | "stay" state ("," state)* "by" Name
state       := a name; it may hold hyphens ("up-to-date")

action      := "action" Name "on" Name "{" action-line* "}"
action-line := "by" actor ("," actor)*        actor := "user" | "provider" | "system" | role-name
             | "command" string
             | "input" name "?"? ":" Type
             | ("missing" | "invalid") "says" Expression
             | "refuse" Name "when" Expression "says" Expression
             | "sets" name ("," name)*
             | "emits" string ("," string)*

derive      := "derive" name "on" Name ":" Type "=" Expression
event       := "event" Name string "in" Type ("carries" Name)?

# Actors and files
role        := "role" name string
use         := "use" Name ("(" name ")")? ("," Name ("(" name ")")?)* "from" string

# Shapes of state
variant     := "variant" Name ("backed by" Type)? "on" name "{" "singleton"? property* case* "}"
case        := "case" state property*

# Contracts
wire        := "wire" Name "{" field* "}"
field       := name "?"? ":" WireType ("::" detail ("," detail)*)?
message     := "message" Name "in" Name ("over" Name)? "{" message-line* "}"
message-line:= "type" string ("," string)* | "carries" WireType | "about" Name | field
api         := "api" Name "over" channel "{" api-line* "}"      channel := "websocket" | "http" | "ipc"
api-line    := "to" name ("," name)*
             | "call" string ("runs" Name ("," Name)*)? ("takes" WireType)? ("returns" WireType)?
             | "read" string ("of" Name)? ("takes" WireType)? ("returns" WireType)?
             | "stream" string "of" Name ("takes" WireType)?

# Storage
storage     := "storage" Name "in" sql-name "{" storage-line* "}"
storage-line := "column" name sql-type "null"? "json"? ("from" path | "given")? ("as" sql-name)?
             | "document" sql-name "by" Expression                   sql-type := "TEXT" | "INTEGER" | "REAL" | "BLOB" | "NUMERIC"
             | "primary" "key" name ("," name)*
             | "unique"? "index" sql-name "on" term ("," term)* ("where" SQL)?   term := name ("asc" | "desc")? | "(" SQL ")"
             | "unique" name ("," name)*
             | "without" "rowid"
projection  := "projection" Name ("of" Type | "effect" "(" Parameters ")") "from" Type "{" projection-line* "}"
projection-line := "touch" "=" Expression
             | "on" string ("," string)* "=" Expression
             | "untouched" string ("," string)*                     (effect projections only)

# Providers
translate   := "translate" Name "of" Type "in" Alias "{" rule* "}"
rule        := string ("moves" | "records") Name "with" name ("causes" Name ("," Name)*)?
             | string "causes" Name ("," Name)*
             | string "ignores" string
provider    := "provider" Name "{" ("driver" string | "speaks" Name | "sends" string ("," string)*)* "}"

# Apps
screen      := "screen" Name "{" screen-line* "}"
screen-line := "route" string
             | "shows" Name ("," Name)*
             | "offers" Name ("," Name)*
             | "omits" Name string
```

A declaration starts at the beginning of a line, outside any braces, with one of the eighteen keywords and a name. `derive`, `event`, `role` and `use` are one line. Every other form runs to the first later line that holds only `}`. One statement per line. `//` comments are allowed. `Type` and `Expression` are ordinary Vibe and are checked by the Vibe compiler on the line you wrote them. In an action or a `derive`, `it` is the object and `input` is the action's input. `export` before a keyword is accepted; every lowered declaration is exported either way.

Where each form is implemented:

| Forms                                                 | Source                                |
| ----------------------------------------------------- | ------------------------------------- |
| object, shape, link, lifecycle, action, derive, event | `src/compiler/`                       |
| role                                                  | `src/forms/roles/`                    |
| use                                                   | `src/forms/use/`                      |
| singleton, variant                                    | `src/compiler/`, `src/forms/clients/` |
| wire, message, api                                    | `src/forms/contracts/`                |
| storage, projection                                   | `src/forms/persistence/`              |
| translate, provider                                   | `src/forms/providers/`                |
| screen                                                | `src/forms/web/`                      |

## The forms

Each section has the same four parts: what the form is, a declaration from T3 Code, the Vibe it lowers to (copied from the generated `x.onto.vibe`, long lines wrapped or cut with `…`), and what the compiler refuses.

## Core

### object

An object type: a thing with identity. At least one property is a `key`; two or more make a composite key, which the description lists as `"userId, scope"` and which no link may end at, since `via` holds a single key. An object with no key is refused ("needs a key, and has none; or write `singleton`").

**Write** (`packages/contracts/src/ontology/t3code.onto`)

```onto
object Checkpoint backed by OrchestrationV2Checkpoint is InThread {
  key id: CheckpointId
  threadId: ThreadId
  scopeId: CheckpointScopeId
  runId: RunId | null
  status: "ready" | "missing" | "error" | "stale"
}
```

**Lowers to**

```vibe
export type Checkpoint = OrchestrationV2Checkpoint; type Checkpoint_is_InThread = Onto.Implements<Checkpoint, InThread>
type Checkpoint_id = Onto.Property<Checkpoint, "id", CheckpointId>
type Checkpoint_threadId = Onto.Property<Checkpoint, "threadId", ThreadId>
type Checkpoint_scopeId = Onto.Property<Checkpoint, "scopeId", CheckpointScopeId>
type Checkpoint_runId = Onto.Property<Checkpoint, "runId", RunId | null>
type Checkpoint_status = Onto.Property<Checkpoint, "status", "ready" | "missing" | "error" | "stale">
```

`backed by` names an existing type, the way a Palantir object type is backed by a dataset. Each property is a compile-time check that the backing type has that property with a type that fits. If the contract drops `runId` or widens `status`, the build fails on that line of the `.onto` file. An object lists the properties the ontology talks about, not every field of the contract.

Without `backed by`, the object is the schema. It lowers to a Vibe `schema` (an Effect `Schema.Struct` and its type), as in `apps/server/src/persistence/persistence.onto`:

```vibe
export schema OrchestrationCommandReceipt {
  readonly commandId: CommandId
  readonly aggregateKind: "project" | "thread"
  …
}
```

A `key` of type `string` in such an object gets a branded id: `export const BoardId = Schema.String.pipe(Schema.brand("BoardId"))` (`examples/board.onto`).

**Refuses**

- ``object Ticket needs a key, and has none; or write `singleton`. Mark the property that identifies it: `key id: TicketId`.``
- An object that `is` a shape without having its properties; a duplicate name.

### shape

An interface: properties several object types share.

**Write** (`packages/contracts/src/ontology/t3code.onto`)

```onto
shape InThread {
  threadId: ThreadId
}
```

**Lowers to**

```vibe
export interface InThread {
  readonly threadId: ThreadId
}
```

An object that says `is InThread` also lowers to `Onto.Implements<Checkpoint, InThread>`. Code written against `InThread` works on every such object.

**Refuses**

- ``object Ticket is InBoard but has no `boardId`. InBoard requires …``

### link

A relationship between two object types, stored as the `to` object's key in a property of the `from` object. It reads in both directions.

**Write** (`packages/contracts/src/ontology/t3code.onto`)

```onto
link RunThread {
  from Run many
  to Thread one
  via threadId
  forward thread "runs in"
  reverse runs "has"
}
```

**Lowers to**

```vibe
export function threadOfRun(from: Run, all: Iterable<Thread>): Thread | undefined {
  return Onto.findOne(all, (to) => to.id === from.threadId) }
export function runsOfThread(to: Thread, all: Iterable<Run>): ReadonlyArray<Run> {
  return Onto.findMany(all, (from) => from.threadId === to.id) }
```

Two typed traversal helpers, named `<forward>Of<From>` and `<reverse>Of<To>`. The comparison is type-checked, so a link between ids of different brands does not compile. `from … one` makes the reverse helper return one object or `undefined`.

**Refuses**

- ``link TicketBoard points at `Bord`, which is not a declared object. Objects: Ticket.``
- ``link X must end at one Thread: `via` holds a single key. Model many-to-many as an object with two links.``
- `link X ends at DesktopUpdate, a singleton. There is one of it, so no property holds its key; read it directly instead of through a link.`
- A `via` property the `from` object does not have.

### lifecycle

The states one property (or one derived value) of an object moves through, and the action that causes each move.

**Write** (`packages/contracts/src/ontology/t3code.onto`)

```onto
lifecycle CheckpointStatus of Checkpoint.status {
  states ready, missing, error, stale
  initial ready, missing, error
  new -> ready by CaptureCheckpoint
  stay ready by RollBackToCheckpoint
  ready -> stale by SupersedeCheckpoint when "a rollback went past it"
  error -> stale by SupersedeCheckpoint when "a rollback went past a failed capture"
  stale -> ready by RecaptureCheckpoint when "the same point is captured again"
  missing -> error by RecaptureCheckpoint when "the capture was tried again and failed"
}
```

**Lowers to** (all on the first line; shown wrapped)

```vibe
export const CheckpointStatusStates = ["ready", "missing", "error", "stale"] as const
export type CheckpointStatus = (typeof CheckpointStatusStates)[number]
type CheckpointStatus_matches_Checkpoint = Onto.Exact<Checkpoint["status"], CheckpointStatus>
export type CheckpointStatusAction = "CaptureCheckpoint" | "RollBackToCheckpoint" | "SupersedeCheckpoint" | "RecaptureCheckpoint"
export function CheckpointStatusMoves(state: CheckpointStatus | "new"): Onto.Moves<CheckpointStatusAction, CheckpointStatus> { return match (state) {
  when "new": Onto.moves<…>({ CaptureCheckpoint: ["ready"] });
  when "ready": Onto.moves<…>({ RollBackToCheckpoint: ["ready"], SupersedeCheckpoint: ["stale"] });
  when "missing": Onto.moves<…>({ RecaptureCheckpoint: ["error"] });
  …
} }
```

It also lowers to `CheckpointStatusIsTerminal(state)` and to the step function `CheckpointStatusStep(it, to)`, which answers "which action moves this object to that state". The server's event store audit (`apps/server/src/ontology/audit.vibe`) calls the step function on every stored event, so a move a provider reports is checked too. An undeclared move reads: `Run has no declared move from completed to running. From completed: rolled_back by RollBackRun.`

`Onto.Exact` fails to compile unless the lifecycle's states and the contract's states are the same set. The `match` has no default and the state type is a closed union, so server code that matches on it stops compiling when a state is added and not handled.

`new -> state` marks the action that creates the object. `stay a, b by Action` says the action is valid in those states and does not move the object. `when "…"` tells two claims on one transition apart. A lifecycle may track a derived value: `lifecycle ThreadPresence of Thread.presence`.

**Refuses**

- ``lifecycle S moves to `closd`, which is not one of its states. States: open, closed.``
- ``lifecycle S has state `archived`, which nothing reaches. Add `<state> -> archived by <Action>`, list it under `initial`, or remove it.``
- ``lifecycle S: Close (line 8) and Resolve both claim `open -> closed` with nothing to tell them apart. Give each a different `when "condition"`.``
- A lifecycle of an undeclared object or property; a move out of a terminal state.

### action

The only way state changes. An action says who may run it, what it needs, when it is refused, what it changes and what it emits. The states it is valid in come from the lifecycle.

**Write** (`packages/contracts/src/ontology/t3code.onto`)

if (targets.length === 0) return Onto.refused("RespondToRuntimeRequest", "InvalidState", RespondToRuntimeRequest_invalid(it, input), it)
return Onto.refusing(RespondToRuntimeRequest_refuse_NotResumable(it, input), it) ?? Onto.refusing(RespondToRuntimeRequest_refuse_FeedbackNotAllowed(it, input), it)

#### The object a refusal carries

`Refused` has an optional `object`: the object the decider refused. `InvalidState` and every declared `refuse` of an object that exists carry it; `Missing` and `AlreadyExists` do not, and their `Refused` has no `object` key at all (so a test that compares a `Missing` refusal whole still holds). The type is `Onto.Refused<Action, Cause, Object>`, and a decider's `Decision` fills `Object` with its object type, so the caller reads the refused object's properties, typed, to build its own error:

```vibe
// apps/server/src/auth/SessionStore.vibe
const verified = SessionOntology.decideVerifyWebSocketToken(Option.getOrUndefined(row), { now: observedAt })
if (verified._tag === "Refused") {
  return yield* failWebSocketSession(claims.sid, verified.cause, verified.object, observedAt)
}
```

`Onto.refused(action, cause, message, object?)` builds one by hand; `Onto.refusing(refusal, object)` adds the object to a refusal a `refuse` line returned, and is what the decider wraps each of them in. The form lives in `src/runtime/Onto.vibe`; its tests are `src/runtime/Refused.test.vibe`.

```onto
action CancelQueuedRun on Run {
  by user, system
  command "queued-run.cancel"
  input runId: RunId
  missing says `Run ${input.runId} is not queued.`
  invalid says `Run ${input.runId} is not queued.`
  sets status, completedAt, queuePosition
  emits "run.updated"
}
```

A guard that depends on more than the state is a `refuse` line, as in `RespondToRuntimeRequest`:

```onto
  refuse NotResumable when it.responseCapability.type === "not_resumable" says it.responseCapability.reason
```

**Lowers to.** Each line lowers on its own line: `input` to a type, `missing`, `invalid` and `refuse` to a small function, `sets` to a `Pick` of the object. The closing `}` becomes the decider and the event constructor:

```vibe
export type CancelQueuedRunCause = "Missing" | "InvalidState"
type CancelQueuedRun_input_runId = { readonly runId: RunId }
function CancelQueuedRun_missing(input: CancelQueuedRunInput): string { return `Run ${input.runId} is not queued.` }
export type CancelQueuedRunChanges = Pick<Run, "status" | "completedAt" | "queuePosition">
export type CancelQueuedRunInput = CancelQueuedRun_input_runId
export function emitCancelQueuedRun<Env extends object>(
  allowed: Onto.Allowed<"CancelQueuedRun", Run, RunStatus, RunStatus, "run.updated">,
  change: { readonly status: "cancelled" } & Partial<Pick<Run, "completedAt" | "queuePosition">>,
  envelope: Env,
): Env & { readonly type: "run.updated"; readonly payload: Run } {
  return Onto.event(envelope, "run.updated", { ...allowed.object, ...change })
}
export function decideCancelQueuedRun(it: Run | undefined, input: CancelQueuedRunInput): Onto.Decision<"CancelQueuedRun", Run, RunStatus, RunStatus, CancelQueuedRunCause, "run.updated"> {
  if (it === undefined) return Onto.refused("CancelQueuedRun", "Missing", CancelQueuedRun_missing(input))
  const from = it.status
  const targets = RunStatusMoves(from).CancelQueuedRun ?? []
  if (targets.length === 0) return Onto.refused("CancelQueuedRun", "InvalidState", CancelQueuedRun_invalid(it, input))
  return Onto.allowed({ action: "CancelQueuedRun", object: it, from, targets, sets: […], emits: ["run.updated"], builds: "run.updated" })
}
```

**The decider.** `decide<Action>(it, input)` returns `Allowed` (the object, the state it is in, the states it may move to, the properties to set, the events to emit, the event it builds) or `Refused` with a typed `cause` and a `message`. `Missing` and `InvalidState` are built in. An action that creates its object refuses with `AlreadyExists` instead. `refuse` lines are tried in the order written.

**The event.** `emits` names events. The first one that `carries` the action's own object (see [event](#event)) is the event the action builds, and `emit<Action>(allowed, change, envelope)` is its constructor. Three things hold by construction:

- The event cannot be built without an `Allowed`, so the decider ran.
- `status` can only be a state this action moves to. An action that only stays (`stay queued by HoldQueuedRun`) takes no state at all.
- `change` can only hold properties the action `sets`. Setting another is a compile error on the call, and the fix is one word in the `.onto` file.

`envelope` is whatever the caller's event needs besides type and payload (ids, time, routing). An action that creates its object takes the whole new object: `emitDispatchMessage(allowed, made, envelope)`, where `made` must be in a state the lifecycle starts in. When the server computes a whole payload itself, `Onto.event(envelope, allowed.builds, payload)` builds the event without repeating its name.

**Calling it from the server.** A command handler in `apps/server/src/orchestration-v2/Orchestrator.vibe` asks, then builds. `allow(command, decision)` returns the `Allowed` or fails the command with the decider's message as an `OrchestratorDispatchError`:

```vibe
yield* emitEvent(
  Ontology.emitHoldQueuedRun(
    yield* allow(input.command, Ontology.decideHoldQueuedRun(run, {})),
    { queueHeld: true },
    { threadId: thread.id, runId: run.id, providerInstanceId: run.providerInstanceId, occurredAt: input.now },
  ),
)
```

Outside a command (shutdown, recovery, deletion, the queue) the server uses `apps/server/src/ontology/decided.vibe`. `declared(decision)` returns the `Allowed`; a refusal there is a defect of the server, and it dies with the decider's message. `cancelledRun(run, completedAt, envelope)` ends a run nobody finished: a queued run leaves the queue through `CancelQueuedRun`, a run in progress is cancelled through `CancelRun`.

```vibe
try emitEvent(
  try cancelledRun(run, now, { threadId: command.threadId, runId: run.id, providerInstanceId: run.providerInstanceId, occurredAt: now }),
)
```

Every `run.updated` the orchestrator stores is built this way. Five system actions exist for the changes that do not move a run: `HoldQueuedRun` and `UnholdQueuedRun` (set `queueHeld`), `PositionQueuedRun` (sets `queuePosition`), `RecordDelegatedCompletion` (sets `delegatedCompletion`, valid in every state) and `AttachDelegatedTask` (sets `delegatedTaskId`, valid in every state).

**One decider per object for its commands.** Every action with a `command` on one object also lowers, on the object's closing line, to a single decider chosen by the command's `type`:

```vibe
export type CheckpointCommand = ({ readonly type: "checkpoint.rollback" } & RollBackToCheckpointInput)
export function decideCheckpointCommand(it: Checkpoint | undefined, input: CheckpointCommand): ReturnType<typeof decideRollBackToCheckpoint> {
  switch (input.type) { case "checkpoint.rollback": return decideRollBackToCheckpoint(it, input); } }
```

The server hands it the command it received. A command type no action declares is not in the union, so the call does not compile until the action is written.

**Refuses**

- ``action Close sets `state`, which Ticket does not have. Ticket has id, status.``
- ``action Close is used by no lifecycle, so nothing says when it is valid. Add `<state> -> <state> by Close` or `stay <states> by Close` to a lifecycle of Ticket: S.``
- ``action OpenTicket emits `ticket.opend`, which is not a declared event. Events: ticket.opened, ticket.closed, audit.written.``
- An action on an undeclared object; an action with no `by`; a `by` that names neither a built-in actor nor a declared role; an action used by two lifecycles; an action that both creates and changes; two actions on one object with the same `command`.

### derive

A function: a value computed from an object, never stored.

**Write** (`packages/contracts/src/ontology/t3code.onto`)

```onto
derive isAnswerable on RuntimeRequest: boolean = it.status === "pending" && it.responseCapability.type !== "not_resumable"
```

**Lowers to**

```vibe
export function isAnswerable(it: Pick<RuntimeRequest, "status" | "responseCapability">): boolean { return it.status === "pending" && it.responseCapability.type !== "not_resumable" }
```

A derived value that reads its object only through `it.<property>` takes a `Pick` of those properties. A client that holds part of the object (a feed row with a run's `status`) asks the same rule as the server. One that passes `it` whole to another function takes the whole object.

**Refuses**

- A `derive` on an undeclared object. Type errors in the expression come from Vibe, on the same line.

### event

One kind of event in the application's event union, and the object its payload is.

**Write** (`packages/contracts/src/ontology/t3code.onto`)

```onto
event ThreadCreated "thread.created" in OrchestrationV2DomainEvent carries Thread
```

**Lowers to**

```vibe
export type ThreadCreated = Onto.EventOf<OrchestrationV2DomainEvent, "thread.created">; type ThreadCreated_carries_Thread = Onto.Carries<ThreadCreated, Thread>
```

`Onto.EventOf` fails to compile when the union has no event of that type. `Onto.Carries` fails when its payload is not the object. Once a file declares any event, every name an action `emits` must be a declared event.

**Refuses**

- ``event TicketOpened carries `Tiket`, which is not a declared object. Objects: Ticket.``

## Actors and files

One screen of an app: which objects it shows and which actions it offers. The form lives in `src/forms/web/` and is how an interface is tied to the ontology. A screen is usually written in its own file, which imports the lowered module of the ontology it refers to under an alias of its choosing (`import * as T3 from "@t3tools/contracts/ontology"`). The compiler is told which `.onto` file is behind the alias the way `translate` is: it finds an import of `./x.onto.vibe` beside the source by itself, and `uses` in `onto.config.json` (or `--uses T3=t3code.onto` for one file) names the others.
type QueuedRuns_shows_Run = T3.Run
type QueuedRuns_offers_StartQueuedRun = typeof T3.decideStartQueuedRun; type QueuedRuns_offers_EditQueuedRun = typeof T3.decideEditQueuedRun; type QueuedRuns_offers_CancelQueuedRun = typeof T3.decideCancelQueuedRun
export const QueuedRuns = { name: "QueuedRuns", route: null, shows: ["Run"], offers: ["StartQueuedRun", "EditQueuedRun", "CancelQueuedRun"], decide: { StartQueuedRun: T3.decideStartQueuedRun, EditQueuedRun: T3.decideEditQueuedRun, CancelQueuedRun: T3.decideCancelQueuedRun } } as const
`T3` is the alias the file imports the used ontology as; lowering adds no import of its own. An object or action declared in the same file is referred to directly, and a name that two used ontologies both declare is refused. After the description the module also exports `screens`, the same facts as plain JSON.

### role

A kind of actor beyond the built-in `user`, `provider` and `system`.

**Write** (`apps/server/src/guest/guest.onto`)

```onto
role guest "someone a thread's owner invited through a share link to watch the thread and propose messages"
```

An action names the roles that may run it with `by`, beside the built-in actors: `by guest`.

**Lowers to**

```vibe
export const guestRole = { name: "guest", says: "someone a thread's owner invited through a share link to watch the thread and propose messages", may: ["RedeemGuestInvite", "UseGuestSession", "SubmitGuestMessage"] } as const
```

`may` lists every action whose `by` names the role, in declaration order. The description gains `roles`, and `Onto.validActions(ontology, "GuestShare", "joined", "guest")` answers what a guest may do right now.

**Refuses**

- `role Guest must start with a lowercase letter, like the built-in actors user, provider, system.`
- ``role guest runs no action. Add `by guest` to the actions it may run, or remove it.``
- A role named like a built-in actor.

### rpc and requires

Two action lines say who may call an action over the WebSocket RPC: `rpc "<method>"` names the method that runs it, `requires "<area>:<verb>"` the scope a session must hold.

```onto
action StartProjectClone on ProjectClone {
  by user
  rpc "projectClone.start"
  requires "source-control:write"
}
```

lowers, on the `requires` line, to

```vibe
export const StartProjectCloneRequires = "source-control:write" as const
```

and, after the last action of the file that has an `rpc`, to one table from method to scope, in the order written:

```vibe
export const rpcScopes = { "projectClone.start": "source-control:write", … } as const
```

The description gives the action `rpc` and `requires` (absent when not declared). Refused: an `rpc` without `requires`; one method run by two actions that require different scopes (two actions may share a method, as pause and resume share `setEnabled`, when they require the same scope); a second `rpc` or `requires` line on one action; a scope that is not a quoted `area:verb`. The form lives in `src/forms/scopes/`.

### use

Objects declared in another `.onto` file, named so this file can link to them instead of declaring them again.

**Write** (`apps/server/src/scheduledTasks/scheduledTasks.onto`)

```onto
use Project, Thread from "../ontology/t3code.onto"

link ScheduledTaskProject {
  from ScheduledTask many
  to Project one
  via projectId
  forward project "runs in"
  reverse scheduledTasks "has"
}
```

**Lowers to**

```vibe
import type { Project, Thread } from "../ontology/t3code.onto.vibe"
```

A used object may be the `to` end of a link. Its key is `id`; write `Account(accountId)` for another key. The link helpers compare the key with the `via` property, so Vibe checks both against the real types. Lifecycles and actions belong to the file that declares the object.

**Refuses**

- ``Write `use Project from "./other.onto"`, naming objects declared in that file.``
- `` `project` is not an object to use. Write `Name` or `Name(keyProperty)`.``
- Declaring an object and also using it; a lifecycle or an action on a used object.

## Shapes of state

### singleton

An object there is exactly one of. It has no key: `singleton` is the first line of the body.

**Write** (`apps/desktop/src/backend/exposure.onto`)

```onto
object DesktopServerExposure backed by DesktopServerExposureState {
  singleton
  mode: "local-only" | "network-accessible"
  endpointUrl: string | null
  …
}
```

**Lowers to**

```vibe
export type DesktopServerExposure = DesktopServerExposureState

type DesktopServerExposure_mode = Onto.Property<DesktopServerExposure, "mode", "local-only" | "network-accessible">
type DesktopServerExposure_endpointUrl = Onto.Property<DesktopServerExposure, "endpointUrl", string | null>
```

The object lowers as any other. The description marks it `"singleton": true` and its `key` is `""`.

**Refuses**

- ``object DesktopUpdate is a singleton, so it has no key. Remove `key` from id or remove `singleton`.``
- A link that ends at a singleton (see [link](#link)).

### variant

An object that is a discriminated union, with one case per member. Use it when each state carries its own fields.

**Write** (`packages/client-runtime/src/ontology/serverUpdate.onto`)

```onto
variant ServerUpdate on status {
  singleton
  case idle
  case running
    stage: ServerUpdateStage
    fromVersion: string
    targetVersion: string
  case failed
    stage: ServerUpdateStage
    fromVersion: string
    targetVersion: string
    message: string
}
```

`on` names the discriminant. Property lines before the first `case` are fields every member has. With `backed by`, the union is declared elsewhere and the variant is checked against it (`examples/job.onto`); without it, the variant declares the union.

**Lowers to** (the `variant` line, then one line per `case` and per field)

```vibe
export type ServerUpdate = { readonly status: "idle" } | { readonly status: "running"; readonly stage: ServerUpdateStage; readonly fromVersion: string; readonly targetVersion: string } | { readonly status: "failed"; … }; type ServerUpdate_status = Onto.Property<ServerUpdate, "status", "idle" | "running" | "failed">; export const ServerUpdateCases = ["idle", "running", "failed"] …
export type ServerUpdateRunning = Extract<ServerUpdate, { readonly status: "running" }>; type ServerUpdateRunning_fields = Onto.Exact<keyof ServerUpdateRunning, "status" | "stage" | "fromVersion" | "targetVersion">; export function isServerUpdateRunning(it: ServerUpdate): it is ServerUpdateRunning { return it.status === "running" }; export function makeServerUpdateRunning(fields: Omit<ServerUpdateRunning, "status">): ServerUpdateRunning { return { ...fields, status: "running" } }
type ServerUpdateRunning_stage = Onto.Property<ServerUpdateRunning, "stage", ServerUpdateStage>
```

Each member gets a type, a guard and a constructor named after its state (`up-to-date` gives `…UpToDate`). Three compile-time checks keep the variant and the union equal: the cases are exactly the discriminant's values; each member has exactly the fields its `case` lists; each field's type fits.

A variant is an object. Lifecycles, actions, links and derived values name it like any other. An action may `set` the discriminant, the fields before the first `case`, and any field every member has with the same type. A field only some members have is set by building the member with its `make…` constructor.

**Refuses**

- ``variant Job has no `case`. Write one `case <state>` line per member of …``
- ``variant Job declares case `running` twice (first on line 4).``
- `lifecycle JobProgress tracks variant Job, so its states are its cases, one each: …`
- A key inside a case; a field named like the discriminant.

## Contracts

A column is named for its property in snake case unless `as` names it. `null` marks a nullable column, and it must agree with the property: a property whose type has `null` as a member needs `null`, and one without must not have it. Every property has exactly one column and every column names a property. The primary key is the object's `key` (an object may mark several properties `key`, a composite key, in their key order) unless `primary key` lists them. `unique credential` declares a table-level UNIQUE constraint; `unique index` declares a named unique index.

#### JSON columns, derived columns and documents

```onto
storage ProjectedThread in orchestration_v2_projection_threads {
  document payload_json by OrchestrationV2AppThreadJson
  column id TEXT as thread_id
  column defaultProvider TEXT from providerInstanceId
  column providerInstanceId TEXT null
  column createdAt TEXT
  index orchestration_v2_projection_threads_project_updated_idx on projectId, updatedAt
}

storage ProjectedRuntimeRequest in orchestration_v2_projection_runtime_requests {
  document payload_json by OrchestrationV2RuntimeRequestJson
  column id TEXT as runtime_request_id
  column threadId TEXT given
  index orchestration_v2_projection_requests_recovery_idx on threadId where status = 'pending'
}
```

- `column p TEXT json` keeps property `p` as JSON text: written with `Schema.fromJsonString(Schema.Unknown)`, decoded the same way by `find`. A `json` column is TEXT.
- `column c T from a.b` is a derived column: it has no property of its own and holds the value at path `a.b` of the encoded object (`effect_type` from `request.type`). The path's first name must be a property; a one-name path's nullability is checked like a column's. A name that is a property is refused: it is a plain column.
- `document c by Schema` keeps the whole object, encoded by `Schema`, as JSON text in column `c`. The other columns then index the document: they read the encoded form (a `DateTime` is its ISO text, a boolean in an INTEGER column is 0 or 1), properties may go without a column, and a nullable column may keep a property that never holds null. `find` decodes the document.
- `column c T given` takes its value from the caller, beside the document: `upsertX(sql, value, { c })`. Only a document storage takes it.
- An index term is a property (or a derived or given column) with an optional `asc` or `desc`, or a parenthesized SQL expression. `where <SQL>` makes the index partial; the condition is SQL over column names, compared with the migration's text after spacing is made canonical.

A storage with a `json` column or a `document` lowers to `encodeXRow(value)`, which encodes once, and SQL functions that return an `Effect` failing with the schema's error instead of throwing. The file must also import `* as Effect from "effect/Effect"` and `* as Schema from "effect/Schema"`. A storage without either lowers exactly as above.

The `…Table` value is what the migrations must build. A test runs every migration and compares each declared table with SQLite's `PRAGMA table_info` and `index_list` and each index's DDL, and requires every table the migrations build to be declared or listed with the reason it is not (`apps/server/src/persistence/persistence.onto.test.ts`). Shipped migrations are never edited, so when they and a declaration disagree, the declaration or a new migration changes. SQL that does something a storage cannot state (a filtered list, an update of some columns, a merge with the stored row) stays hand-written in the repository, and says why.

#### Effect projections

When the read model is tables, not a value, the cases are effects:

```onto
projection ProjectionRows effect (sql: SqlClient.SqlClient, kept: KeptProjectionWrites) from OrchestrationV2DomainEvent {
  touch = kept.touchThread(event)
  untouched "thread.created", "thread.archived"
  on "thread.created", "thread.archived" = upsertProjectedThread(sql, event.payload)
  on "node.updated" = upsertProjectedNode(sql, event.payload)
  on "checkpoint.rollback-requested" = Effect.void
}
```

lowers to

```vibe
export function applyProjectionRows(sql: SqlClient.SqlClient, kept: KeptProjectionWrites, event: OrchestrationV2DomainEvent) {
  switch (event.type) { case "thread.created": case "thread.archived": return upsertProjectedThread(sql, event.payload)
  case "node.updated": return Effect.andThen(upsertProjectedNode(sql, event.payload), () => kept.touchThread(event))
  case "checkpoint.rollback-requested": return Effect.andThen(Effect.void, () => kept.touchThread(event))
} const unhandled: never = event; return unhandled }; export const ProjectionRowsEvents = [ … ] as const
```

Each case returns its effect; `touch` runs after it unless the event is listed in `untouched`. After the switch `event` must be `never`, so an event type no case handles fails to compile. A case that needs more than a declared write calls a parameter (`kept` above) whose functions stay hand-written, each saying why. The file imports `* as Effect from "effect/Effect"`.

What a coding agent's adapter sends, and what each thing it sends does to an ontology. Both forms live in their own file and read another ontology through an ordinary Vibe import of its lowered module; `in T3` names that import. From `packages/provider-core/src/server/providers.onto`:
What fails to compile, in Vibe: an event of the union with no line, or a line for an event the union does not have (`Onto.Exact`); a `with` field that does not carry the named object; a `sends` entry that is not a mapped event. What `onto check` refuses: a `translate` whose `in` alias is not an imported `.onto.vibe` module; an object the used ontology does not declare; `moves` on an object without a lifecycle; `causes` naming an action that does not exist or is not `by provider`; an action `by provider` without a `command` that no event causes (through a `moves` line on its object or a `causes`; an action with a command reaches the server as that command); a mapped event no provider sends; a provider that sends an unmapped event, has no `driver` or `speaks`, or repeats another provider's driver; the same event mapped twice. `onto compile` and `onto check` load each `import * as Alias from "./name.onto.vibe"` from the `name.onto` beside it, and an alias that `onto.config.json` names under `uses` (`{ "<file.onto>": { "T3": "<t3code.onto>" } }`) from the file it names, which is how a file imports the shared ontology from a package (`import * as T3 from "@t3tools/contracts/ontology"`); `lower(source, { uses: { Alias: description } })` does the same in code.

#### What a provider can do: `capabilities`, `can`, `cannot`, `is`, `like`

A `provider` may say what its adapter can do. From `packages/provider-core/src/server/providers.onto`:

```onto
provider Pi {
  driver "pi"
  speaks ProviderEvent
  sends "provider_session.updated", "provider_turn.updated"
  capabilities OrchestrationV2ProviderCapabilities
  is runtimePolicy.enforcement "client-boundary"
  can sessions supportsModelSwitchInSession, supportsProviderSwitchingViaHandoff
  // Restart on mode changes so the permission hook retains one immutable lifetime policy.
  cannot sessions supportsMultipleProviderThreadsPerSession, supportsRuntimeModeSwitchInSession, pendingRequestsSurviveRestart
}

provider Grok {
  …
  capabilities OrchestrationV2ProviderCapabilities like AcpRegistry
  can tools supportsMcpTools
}
```

```
capability  := "capabilities" Type ("like" Name)?
             | ("can" | "cannot") group name ("," name)*
             | "is" group "." name value        (a string, number, true, false or null)
```

`can` sets the named flags of a group to `true`, `cannot` to `false`, `is` sets one value. They lower to one constant on the provider's closing line, `export const PiCapabilities = { runtimePolicy: { … }, sessions: { … }, … } satisfies OrchestrationV2ProviderCapabilities`, so a flag left out, misspelled or of the wrong type does not compile. `like Other` starts from `OtherCapabilities` (`{ ...OtherCapabilities, tools: { ...OtherCapabilities.tools, supportsMcpTools: true } }`), changing only the groups and keys its own lines name. Each adapter returns its provider's constant. `onto check` refuses a capability named twice, capability lines without `capabilities Type`, and a `like` that does not name a provider with capabilities declared earlier in the file.

#### How each event is stored: `as`, `at`, `through`

A line may end with three clauses that say what the server stores for the event:

```onto
  "message.updated" records Message with message as "message.updated" at thread message.threadId, run message.runId, node message.nodeId
  "node.updated" records ExecutionNode with node as "node.updated" at thread node.threadId, run node.runId, node node.id through unlessStored
  "turn.terminal" causes CompleteRun, FailRun through terminalTurn
  "command_output.delta" ignores "live output goes to the command output hub and is never stored"
```

```
rule        := … ("as" string)? ("at" key path ("," key path)*)? ("through" name)?
key         := "thread" | "run" | "node"
```

`as` names the stored event the snapshot (the `with` field) becomes; `at` files it under a thread, run and node read from paths into the provider event (a path that is `null` or `undefined` is left out, so the caller's own thread, run or node applies); `through` names a hand-written step the event passes on the way, for work that reads the store or builds the stored event itself. Once one line of a translate says how it is stored, every line must: by `as`, by `through`, or by `ignores`. Such a translate also lowers to one function on its closing line:

```vibe
export type ProviderEventDraft = ReturnType<typeof ProviderEvent_draft_MessageUpdated> | …
export interface ProviderEventSteps<Out> { readonly unlessStored: (event: Extract<ProviderAdapterV2Event, { readonly type: "node.updated" }>, draft: …) => Out; readonly terminalTurn: (event: …) => Out; … }
export function translateProviderEvent<Out>(event: ProviderAdapterV2Event, on: { readonly record: (draft: ProviderEventDraft) => Out; readonly ignore: (reason: string) => Out; readonly steps: ProviderEventSteps<Out> }): Out { switch (event.type) { … } }
```

A line with `as` and no step goes to `record` with its draft (`{ type, payload, threadId?, runId?, nodeId? }`); a line with a step goes to that step, with the draft when it has `as`; an `ignores` line without a step goes to `ignore`. The switch has a case for every mapped event and the mapped events equal the union's, so it needs no default. The server's `ProviderEventIngestor.normalize` is `translateProviderEvent` and its steps. `onto check` also refuses: `as` on a line without `with`, `at` without `as`, a key named twice in `at`, a line that does not say how it is stored when another does, and one step serving two events.

### wire

A struct that crosses the wire. The declaration is the schema: there is no hand-written `Schema.Struct` beside it.

**Write** (`packages/contracts/src/orchestrationV2Objects.onto`)

```onto
wire OrchestrationV2CheckpointScope {
  id: CheckpointScopeId
  threadId: ThreadId
  runId: RunId | null
  nodeId: NodeId
  parentScopeId: CheckpointScopeId | null
  providerThreadId: ProviderThreadId | null
  kind: "root_run" | "subagent" | "tool" | "provider_thread" | "manual"
  ordinalWithinParent: NonNegativeInt
  advancesAppRunCount: boolean
  cwd: TrimmedNonEmptyString
  createdAt: DateTime.Utc
}
```

**Lowers to**, line for line

```vibe
export const OrchestrationV2CheckpointScope = Schema.Struct({
  id: CheckpointScopeId,
  threadId: ThreadId,
  runId: Schema.NullOr(RunId),
  nodeId: NodeId,
  parentScopeId: Schema.NullOr(CheckpointScopeId),
  providerThreadId: Schema.NullOr(ProviderThreadId),
  kind: Schema.Literals(["root_run", "subagent", "tool", "provider_thread", "manual"]),
  ordinalWithinParent: NonNegativeInt,
  advancesAppRunCount: Schema.Boolean,
  cwd: TrimmedNonEmptyString,
  createdAt: Schema.DateTimeUtc,
}); export type OrchestrationV2CheckpointScope = typeof OrchestrationV2CheckpointScope.Type
```

A wire type is written as a type and read as a schema:

| You write                                | It lowers to                                                                                                 |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `string`, `number`, `boolean`, `unknown` | `Schema.String`, `Schema.Number`, `Schema.Boolean`, `Schema.Unknown`                                         |
| `DateTime.Utc`                           | `Schema.DateTimeUtc`                                                                                         |
| `"a"`, `"a" \| "b"`                      | `Schema.Literal("a")`, `Schema.Literals(["a", "b"])`                                                         |
| `T \| null`, `T \| undefined`            | `Schema.NullOr(T)`, `Schema.UndefinedOr(T)`                                                                  |
| `A \| B`                                 | `Schema.Union([A, B])`; literals among the members are gathered into one `Schema.Literals`, after the others |
| `T[]`                                    | `Schema.Array(T)`                                                                                            |
| `{ a: T, b?: U }`                        | `Schema.Struct({ a: T, b: Schema.optional(U) })`                                                             |
| `name?: T`                               | `name: Schema.optional(T)`                                                                                   |
| anything else                            | itself: the name of a schema in scope, or any schema expression                                              |

Schema detail follows `::`, comma separated, and applies in the order written:

| Detail                                    | It adds                                                                                            |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `int`                                     | `.check(Schema.isInt())`                                                                           |
| `min 0`, `max 10`                         | `.check(Schema.isGreaterThanOrEqualTo(0))`, `.check(Schema.isLessThanOrEqualTo(10))`               |
| `nonEmpty`, `minLength 2`, `maxLength 64` | `.check(Schema.isMinLength(1))`, `.check(Schema.isMinLength(2))`, `.check(Schema.isMaxLength(64))` |
| `pattern /^[a-z]+$/`                      | `.check(Schema.isPattern(/^[a-z]+$/))`                                                             |
| `brand "EventId"`                         | `.pipe(Schema.brand("EventId"))`                                                                   |

So `id: string :: nonEmpty, maxLength 64, brand "EventId"` is a branded, bounded string. Field order is wire order: the encoded object writes its keys in the order the fields are declared.

**Refuses**

- `` `shiny` is not a schema detail. Use int, min <n>, max <n>, nonEmpty, minLength <n>, maxLength <n>, pattern /<regex>/, brand "<Name>", separated by commas.``
- A field declared twice; a name used by two of wire, message, message union, api or object.

### message

One tagged member of a wire union: an event or a command. `in` names the union, `over` names a `wire` whose fields every member starts with. A message either `carries` a payload or declares its own fields.

**Write.** No T3 Code file declares a message yet; `orchestrationV2Objects.onto` holds wires only. This is the compiler's own test source (`src/forms/contracts/Contracts.test.vibe`):

```onto
message RunChanged in RunEvent over EventBase {
  type "run.created", "run.updated"
  carries Run
  about Run
}

message RunDeleted in RunEvent over EventBase {
  type "run.deleted"
  runId: RunId
}
```

**Lowers to**

```vibe
export const RunChanged = Schema.Struct({ ...EventBase.fields, type: Schema.Literals(["run.created", "run.updated"]), payload: Run,
}); export type RunChanged = typeof RunChanged.Type
export const RunDeleted = Schema.Struct({ ...EventBase.fields, type: Schema.Literal("run.deleted"),
  runId: RunId,
}); export type RunDeleted = typeof RunDeleted.Type; export const RunEvent = Schema.Union([RunChanged, RunDeleted]); export type RunEvent = typeof RunEvent.Type
```

The union is written once, on the closing line of its last member, with the members in the order declared. `about` records which object the message is about, for the description.

`message` and `event` are different things. `event` types one member of a union that is written somewhere else. `message` is where the union's schema is written.

**Refuses**

- ``message A has no wire type. Add `type "object.verb"`.``
- ``message B and A both claim `a.b` in U. One wire type belongs to one message.``
- ``message B is in U over `Other`, but A is over `Base`. Every message of a union shares one base.``
- A message `about` something not declared in the file.

### api

What clients may reach, to whom it is offered and over which channel.

**Write.** No T3 Code file declares an api yet. From the same test source:

```onto
api RunApi over websocket {
  to owner, guest
  call "runs.dispatch" runs CancelQueuedRun takes RunCommand
  read "runs.get" of Run takes { id: RunId } returns Run
  stream "runs.subscribe" of RunEvent
}
```

**Lowers to**

```vibe
export const RunApi = { name: "RunApi", channel: "websocket", audience: ["owner", "guest"], entries: [{ kind: "call", method: "runs.dispatch", runs: ["CancelQueuedRun"], of: null }, …] } as const; export type RunApiMethod = (typeof RunApi)["entries"][number]["method"]
```

`RunApiMethod` is the closed union of method names. The description records every entry with its `takes` and `returns`, so a client can ask which actions an api exposes. The form does not build the RPC group: see [Limits](#limits).

**Refuses**

- ``api A is over `carrier`, which is not a channel. Channels: websocket, http, ipc.``
- ``api A does not say who may use it. Add `to <audience>, …`.``
- ``call "x" runs `Close`, which is not a declared action. Actions: none.``
- ``stream "x" must be `of` a message union declared here. Message unions: none.``
- A method exposed twice; `runs` on a read or a stream; a read `of` something not declared in the file.

## Storage

### storage

Where an object is kept: the table, a column for each property, the primary key and the indexes. The name is an object declared in the same file.

**Write** (`apps/server/src/persistence/persistence.onto`)

```onto
storage OrchestrationCommandReceipt in orchestration_command_receipts {
  column commandId TEXT
  column aggregateKind TEXT
  column aggregateId TEXT
  column commandType TEXT
  column acceptedAt TEXT
  column resultSequence INTEGER
  column status TEXT
  column error TEXT null
  index idx_orch_command_receipts_aggregate on aggregateKind, aggregateId
  index idx_orch_command_receipts_sequence on resultSequence
}
```

A column is named for its property in snake case unless `as` names it. `null` marks a nullable column and must agree with the property's type. Every property has exactly one column and every column names a property. The primary key is the object's `key` unless `primary key` lists the properties of a composite key. `unique a, b` is a table-level UNIQUE constraint; `unique index` is a named unique index.

**Lowers to** (the first line, then the closing line)

```vibe
export const OrchestrationCommandReceiptTable = {"object":"OrchestrationCommandReceipt","table":"orchestration_command_receipts","columns":[{"property":"commandId","column":"command_id","type":"TEXT","nullable":false,"primaryKey":true}, …],…} as const

export type OrchestrationCommandReceiptRow = typeof OrchestrationCommandReceipt.Encoded; export type OrchestrationCommandReceiptKey = Pick<OrchestrationCommandReceiptRow, "commandId">; export function insertOrchestrationCommandReceipt(sql: SqlClient.SqlClient, row: OrchestrationCommandReceiptRow) { return sql`INSERT INTO orchestration_command_receipts (command_id, aggregate_kind, …` … }; …
```

The closing line holds `insert…`, `upsert…`, `insert…IfAbsent`, `find…` and `delete…`. `upsert` updates every non-key column on a key conflict. `insert…IfAbsent` returns the key when it inserted and nothing when the row was there. Rows are written in the schema's encoded form. The file must import `* as SqlClient from "effect/sql/SqlClient"`.

The `…Table` value is what the migrations must build. `apps/server/src/persistence/persistence.onto.test.ts` runs every migration and compares each declared table with SQLite's `PRAGMA table_info` and `index_list`. Shipped migrations are never edited: when they and a declaration disagree, the declaration or a new migration changes. SQL a storage cannot state (a filtered list, an update of some columns, a JSON column) stays hand-written in the repository.

**Refuses**

- ``storage Ticket keeps no column for `note`. Every property of Ticket needs `column <property> <type>`.``
- ``column note is NOT NULL, but Ticket.note is `string | null`, which holds null. Write `column note TEXT null`.``
- A column that names no property; an unknown statement (the message lists the valid ones).

### projection

Which events update a read model, and how.

**Write** (`apps/server/src/orchestration-v2/projections.onto`)

```onto
projection ThreadProjection of OrchestrationV2ThreadProjection from OrchestrationV2DomainEvent {
  touch = { ...it, thread: { ...it.thread, updatedAt: event.occurredAt }, updatedAt: event.occurredAt }
  on "thread.pull-request-link-updated" = { ...it, thread: applyThreadPullRequestLinkUpdate(it.thread, event.payload) }
  on "thread.active-reordered", "thread.pull-request-synced" = { ...base, thread: event.payload, updatedAt: event.payload.updatedAt }
  on "thread.visited", "thread.marked-unread" = { ...it, thread: event.payload }
  …
}
```

**Lowers to**, line for line

```vibe
export function applyThreadProjection(it: OrchestrationV2ThreadProjection, event: OrchestrationV2DomainEvent): OrchestrationV2ThreadProjection {
  const base: OrchestrationV2ThreadProjection = { ...it, thread: { ...it.thread, updatedAt: event.occurredAt }, updatedAt: event.occurredAt }
  switch (event.type) { case "thread.pull-request-link-updated": return { ...it, thread: applyThreadPullRequestLinkUpdate(it.thread, event.payload) }
  case "thread.active-reordered": case "thread.pull-request-synced": return { ...base, thread: event.payload, updatedAt: event.payload.updatedAt }
  case "thread.visited": case "thread.marked-unread": return { ...it, thread: event.payload }
  …
```

In an expression, `it` is the read model before the event, `base` is the result of `touch`, and `event` is narrowed to the types its line names. The switch has no default and the function returns the read model, so an event type no line handles fails to compile on the projection's first line. `<Name>Events` lists the handled types in order.

**Refuses**

- `projection P already handles "a" on line 2. An event updates a read model one way.`
- `` `touch` comes before the first `on` in projection P.``
- ``projection P handles no event. Add `on "<event type>" = <expression>`.``

## Providers

### translate

What each event a coding agent's adapter sends does to an ontology.

**Write** (`apps/server/src/provider/providers.onto`)

```onto
import type { ProviderAdapterV2Event } from "@t3tools/provider-core/server/ProviderAdapter"
import * as T3 from "../ontology/t3code.onto.vibe"

translate ProviderEvent of ProviderAdapterV2Event in T3 {
  "app_thread.created" records Thread with appThread causes CreateThread
  "provider_session.updated" moves ProviderSession with providerSession
  "provider_turn.updated" moves ProviderTurn with providerTurn causes BeginRun, AdoptRun, ReopenRun
  "node.updated" records ExecutionNode with node
  "plan.updated" ignores "plans are not objects of the ontology; the server stores them as they come"
  "turn.terminal" causes CompleteRun, FailRun
  …
}
```

One line per event. `moves` says the event carries a snapshot of an object with a lifecycle, and the snapshot's state decides the action. `records` stores a snapshot without deciding a move. `causes` names further actions the event leads to. `ignores` says why the event changes nothing. `in T3` names the import of the ontology it reads.

**Lowers to**

```vibe
export type ProviderEventType = "app_thread.created" | "provider_session.updated" | …; type ProviderEvent_maps_every_event = Onto.Exact<ProviderAdapterV2Event["type"], ProviderEventType>
type ProviderEvent_ProviderTurnUpdated_carries_ProviderTurn = Onto.Exact<Extract<ProviderAdapterV2Event, { readonly type: "provider_turn.updated" }>["providerTurn"], T3.ProviderTurn>; export const decideProviderTurnUpdatedActions: ReadonlyArray<T3.ProviderTurnStatusAction> = ["OpenProviderTurn", "StartProviderTurn", …]; export function decideProviderTurnUpdated(stored: T3.ProviderTurn | undefined, next: T3.ProviderTurn): Onto.EventMove<…> { … }
export const ProviderEvent: { readonly [E in ProviderEventType]: Onto.EventRule } = {"app_thread.created":{"does":"records","object":"Thread","field":"appThread","causes":["CreateThread"],"reason":null}, …}
```

A `decide<Event>` decider takes the stored object (`undefined` before it exists, which is the state `new`) and the snapshot. It returns `Unchanged` when the state is the same, `Moved` with the provider action of the lifecycle that makes the move, or `Refused` with cause `NoMove` and a message that names what a provider may do from there. `ProviderEvent["provider_turn.updated"]` answers "what does a provider sending this do".

**Refuses**

- In Vibe: an event of the union with no line, or a line for an event the union lacks (`Onto.Exact`); a `with` field that does not carry the named object.
- `translate ProviderEvent: AdoptRun is run by provider, and no provider event causes it`
- An `in` alias that is not an imported `.onto.vibe` module; an object the used ontology does not declare; `moves` on an object without a lifecycle; `causes` naming an action that does not exist or is not `by provider`; the same event mapped twice; a mapped event no provider sends.

### provider

One coding agent's adapter: its driver and the events it sends.

**Write** (`apps/server/src/provider/providers.onto`)

```onto
provider Codex {
  driver "codex"
  speaks ProviderEvent
  sends "app_thread.created", "provider_thread.updated", "provider_turn.updated", "node.updated", "subagent.updated", "message.updated", "turn_item.updated", "runtime_request.updated", "plan.updated", "command_output.delta", "turn.terminal"
}
```

**Lowers to**

```vibe
const Codex_sends: ReadonlyArray<ProviderEventType> = ["app_thread.created", "provider_thread.updated", …]
export const CodexProvider: Onto.ProviderDeclaration<ProviderEventType> = { name: "Codex", driver: "codex", speaks: "ProviderEvent", sends: Codex_sends }
```

**Refuses**

- In Vibe: a `sends` entry that is not a mapped event.
- A provider that sends an unmapped event, has no `driver` or `speaks`, or repeats another provider's driver.

## Apps

### screen

One screen of an app: which objects it shows and which actions it offers.

**Write** (`apps/web/src/ontology/web.onto`)

```onto
screen QueuedRuns {
  shows Thread, Run
  offers StartQueuedRun, PromoteQueuedRunToSteer, EditQueuedRun, CancelQueuedRun, ResumeQueue
  omits ReorderQueuedRun "No control in the web app sends queued-run.reorder."
}
```

**Lowers to**

```vibe
export type QueuedRunsObject = "Thread" | "Run"; export type QueuedRunsAction = "StartQueuedRun" | "PromoteQueuedRunToSteer" | "EditQueuedRun" | "CancelQueuedRun" | "ResumeQueue"
type QueuedRuns_shows_Thread = Base.Thread; type QueuedRuns_shows_Run = Base.Run
type QueuedRuns_offers_StartQueuedRun = typeof Base.decideStartQueuedRun; …

export const QueuedRuns = { name: "QueuedRuns", route: null, shows: ["Thread", "Run"], offers: ["StartQueuedRun", …], decide: { StartQueuedRun: Base.decideStartQueuedRun, …, ResumeQueue: Base.decideResumeQueue } } as const
```

`Base` is the lowered module of the ontology the screens refer to, imported after the last line (`import * as Base from "@t3tools/contracts/ontology"`). See [Cross-file references](#cross-file-references) for how the compiler is told which one. An object or action declared in the same file is referred to directly. After the description the module also exports `screens`, the same facts as plain JSON.

A component asks its screen, never the object's state:

```ts
import { offer } from "@t3tools/onto/web"
const cancel = offer(Web.QueuedRuns.decide.CancelQueuedRun(run, { runId: run.id }))
<Button disabled={!cancel.enabled} title={cancel.reason ?? "Remove from queue"} />
```

`offer` turns a decision into `{ enabled, reason, cause }`. `reason` is the ontology's refusal message.

**Refuses**

| Rule                                                      | Example message                                                                                                                                                |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A screen that offers an undeclared action                 | ``screen Board offers `ClosTicket`, which is not a declared action. Actions a user may run: OpenTicket, CloseTicket.``                                         |
| A user action that no screen offers                       | ``action RenameTicket may be run by a user, and no screen offers it. Add `offers RenameTicket` to a screen that shows Ticket, or `omits RenameTicket "why"`.`` |
| An offer of an action only the provider or system may run | ``screen Board offers `AuditTicket`, which only system may run. A screen offers what a user may do.``                                                          |
| An offer on an object the screen does not show            | ``screen Board offers CloseTicket, which acts on Ticket, and does not show Ticket. Add `shows Ticket`.``                                                       |

Also refused: a screen that shows nothing or shows an undeclared object; a name listed twice in one screen; a screen named like another declaration; an action both offered and omitted; `omits` without a reason or of something a user may not run. `omits Action "why"` is the one way to leave a user action out of an app, and it puts the reason in the source.

## The description

After the last line, the lowered module exports `ontology`, a plain JSON value of type `Onto.Description`: every object with its properties, key, lifecycle, actions and derived values; every link; every lifecycle with its transitions; every action with who may run it, its command, inputs, the states it is valid in, its refusal causes, what it sets and what it emits; roles, when the file declares any. `Onto.validActions(ontology, "RuntimeRequest", "pending", "user")` answers "what may a user do to this object right now". `Onto.can(ontology, "InterruptRun", "queued")` answers one action in one state. `onto describe` writes the same JSON to a file.

Also refused: two actions on one object that run the same `command` (the command decider would pick only the first); an object with no key that is not a `singleton` (an object may have several keys, a composite key), or a singleton with a key; a link to an object whose key is composite; a link that ends at a singleton; a variant with no `case`, a duplicate case, a key inside a case, or a field named like its discriminant; a lifecycle of the discriminant of a variant whose states are not exactly its cases; a duplicate name; a link whose `via` property the `from` object lacks; a link that ends at `many`; a lifecycle of an undeclared object or property; a move out of a terminal state; an action on an undeclared object; an action with no `by`; an action used by two lifecycles; an action that both creates and changes; a `derive` on an undeclared object; an object that `is` a shape without having its properties; an unknown statement in any form (the message lists the valid ones).

## Lowering guarantees

- Line N of the lowered `.vibe` is line N of the `.onto`. The description and the imports the compiler adds are appended after the last line.
- Lines outside a declaration are not changed.
- The runtime module is `@t3tools/onto/runtime` by default. `--runtime`, or the `runtime` key of `onto.config.json`, changes it for a file.
- The lowered file is generated and ignored by git. Nobody runs `onto compile` by hand: every script that reads sources lowers first (see [Tooling](#tooling)).
- Type errors inside `Type` and `Expression` text come from `vibelang` with the `.onto` line number, because lowered code keeps its line. Columns are not mapped.
- Every onto error is `file:line: message`, the message names the valid choices, and all errors are reported at once. An unknown statement in any form lists the valid statements.

## Cross-file references

One ontology per file. Two forms refer to another file, and both stay:

| Form                                  | Where it is written                                        | What it gives                                                                                                                                      |
| ------------------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `use Project, Thread from "./x.onto"` | In the source                                              | Another file's objects, as the `to` end of a link. Lowers to a type import. Needs no option.                                                       |
| `uses`                                | `onto.config.json`: per file, import alias to `.onto` path | Another file's lifecycles and actions, for `translate … in Alias`. An `import * as A from "./x.onto.vibe"` with `x.onto` beside it needs no entry. |

```json
"uses": {
  "apps/server/src/provider/providers.onto": { "T3": "packages/contracts/src/ontology/t3code.onto" }
}
```

A third form is deprecated. The `screen` form on this branch still reads its ontology through `--with <base.onto> [--with-module <module>]` on the command line, or the `with` key of `onto.config.json` (`apps/web/src/ontology/web.onto` is the one user). The lead's ruling removes it: port to an import plus `uses`, and write no new `--with`.

`apps/server/src/ontology/t3code.onto.vibe` is a hand-written one-line re-export of `@t3tools/contracts/ontology`, kept so the server's `use … from "../ontology/t3code.onto"` lines resolve. It is the only tracked file with that suffix.

- One ontology per file. Three forms refer across files: `use` links to another file's objects, `translate` reads the ontology it names with `in`, and `screen` reads the ontologies behind the aliases its file imports (`uses`). Lifecycles and actions stay with the file that declares the object.

## Tooling

A `.onto` file is compiled in place. `onto.config.json` at the repository root names the directories that hold sources (`include`), the paths that are skipped (`exclude`) and the sources that import a runtime module other than `@t3tools/onto/runtime` (`runtime`). Every command finds that file from the directory it runs in.

| Command                                    | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `onto compile --all`                       | Lowers every source beside itself as `x.onto.vibe`. Writes a file only when its text changes, and removes a lowered file whose source is gone. Exit code 1 with `file.onto:line: message` for each problem.                                                                                                                                                                                                                                                             |
| `onto compile --all --watch`               | The same, again each time a `.onto` file changes.                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `onto check --all`                         | The ontology rules, without writing.                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `onto fmt --all`, `onto fmt --check --all` | Formats the declaration forms: the header on one line with single spaces, one statement per line indented two spaces, the closing brace in the first column, no trailing whitespace. The expression of a one-line `derive` or `event` is not touched. Lines outside a form are Vibe and are formatted as `vibelang-format` formats a `.vibe` file (each form is held in place while they are). `--check` writes nothing and exits 1 naming the files that would change. |
| `onto run [--watch] -- <command>`          | Lowers every source, then runs the command. Each line the command prints about `x.onto.vibe` is rewritten to name `x.onto`; the line number is the same, because lowering keeps lines, and a line past the end of the source (the appended description) becomes its last line. The exit code is the command's.                                                                                                                                                          |

So a Vibe type error, an ESLint or oxlint report and a test failure in lowered code all read `x.onto:line`. A report that gives a column (`x.onto(47,29)`, `x.onto:47:29`) gives the column in the `.onto` line: lowering copies a declaration's Vibe expressions character for character, so the column is found through the copied text around it, and a report about code the lowering wrote itself points at the start of the declaration's line.

Where the pipeline calls them:

- **Type-check and tests.** A package that owns a `.onto` file wraps its own scripts: `onto run -- vibelang --noEmit`, `onto run -- vp test run`. The root `typecheck` and `test` scripts stay plain `vp run -r …`, which runs those.
- **Declaration build.** `build:declarations` (and so `pnpm install`, through `prepare`) runs `onto compile --all` first.
- **Vitest, `vp dev`, `vp build`.** The Vite plugin `@t3tools/onto/vite` (in the root `vite.config.ts`) lowers when the configuration loads and again when a dev server or a test watcher sees a `.onto` file change.
- **The server's dev loop.** `onto run --watch -- node --watch …`: a saved `.onto` file is lowered, and Node restarts on the changed `x.onto.vibe`.
- **Lint.** `onto check --all` and `onto fmt --check --all` lint the sources for onto's own rules; oxlint and ESLint then lint the lowered Vibe under `onto run`, so their messages name the `.onto` line.
- **Format.** `fmt` and `fmt:check` end with `onto fmt`, which formats a `.onto` file whole: the forms itself, the Vibe lines through `vibelang/format`. `vibelang-format` does not read `.onto` files.
- **knip.** `@t3tools/onto/knip` is the knip compiler for `.onto`: importing it lowers every source, and a `.onto` file is read as its lowered Vibe.
- **Pre-commit.** The hook runs `onto check --all` and `onto fmt --check --all`.

`onto describe`, `graph`, `doc`, `explain <Name>` and `can <Action> <state>` read one file: the JSON description, the diagram (SVG or `--mermaid`), Markdown tables, one declaration in sentences, and whether an action is valid in a state (exit code 2 when it is not). The single-file `onto check <file>` finds `uses` only beside the import; for `providers.onto` use `--all`.

`editor/` holds a TextMate grammar (`source.onto`, which embeds `source.vibe`), a language configuration and a VS Code extension manifest. [pipeline.md](pipeline.md) lists every check the repository runs, its command and its result.

## Limits

- A declaration body is line-based: one statement per line, and the body ends at the first line that is only `}`.
- An object has one key or several (a composite key), or is a `singleton`. No link may end at an object whose key is composite.
- A link holds one key. Model many-to-many as an object with two links.
- An action builds one event: the first it emits that carries its object. The other events it emits (a node or a turn item that changes with it) are still built by the server.
- `Refused` carries the action, a cause and a message. It does not carry the refused object.
- A decider takes the whole object. Only `derive` accepts a partial one (a `Pick` of what it reads).
- `api` records the surface and its typed method names. It does not lower to an RPC group, and its `takes` and `returns` types are recorded, not checked. No T3 Code file declares a `message` or an `api` yet.
- A wire field is one line, so a struct too long for one line belongs in its own `wire`.
- Vibe has no loader hook for project file types, so the lowered `.onto.vibe` file is written next to the source. VIP-83 (`docs/design/vips/0083-project-file-types.md` on vibelang `alpha/t3-ontology`) proposes the hook.

## Next: ids as `schema … = brand` (VIP-77)

Today an object declared in the file gets its id from `Schema.brand`, because the Vibe this branch pins (0.0.15, commit 21ea9941) has no shorter form:

```vibe
export const BoardId = Schema.String.pipe(Schema.brand("BoardId")); export type BoardId = typeof BoardId.Type
```

VIP-77 (`docs/design/vips/0077-schema-brand-where.md`, on vibelang `alpha/train`) adds `brand` and `where` to `schema`. With it the same line lowers to

```vibe
export schema BoardId = brand string
```

which is one declaration instead of two, and the brand's name comes from the declaration, so a renamed object cannot keep a stale brand string. `where` then gives properties a refinement in the place they are declared. A property written `ordinal: int where 0..100000` in a standalone object would lower to the same text inside the `schema`, and VIP-77's literal check (`EK7704`) would reject a constant that breaks it. Two things would have to change in `Emit.vibe`: the id line above, and passing a property's `where …` tail through untouched. The lowering is not switched in this branch because it would move the fork to a newer toolchain than the rest of the fork is checked against.
