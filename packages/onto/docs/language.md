# The onto language

onto is a superset of [Vibe](https://vibelang.sh). A `.onto` file is a Vibe module plus seven declaration forms for a domain's ontology: `object`, `shape`, `link`, `lifecycle`, `action`, `derive` and `event`, plus the forms below them, `variant` and the `singleton` modifier among them. The compiler (`src/compiler/`, written in Vibe) lowers each form to typed Vibe on the lines the form occupied and leaves every other line alone. `vibe` then type-checks the result.

The model is Palantir's ontology: object types with properties and a key, link types read in both directions, action types that are the only way state changes and that say who may run them and when, functions for derived values, and interfaces for shared shapes.

## Grammar

```
file        := (declaration | vibe-line)*
declaration := object | shape | link | lifecycle | action | derive | event | role | use | variant

object      := "object" Name ("backed by" Type)? ("is" Name ("," Name)*)? "{" "singleton"? property* "}"
shape       := "shape" Name "{" property* "}"
property    := "key"? name "?"? ":" Type

link        := "link" Name "{" link-line* "}"
link-line   := ("from" | "to") Name ("one" | "many")
             | "via" path
             | ("forward" | "reverse") name string

lifecycle   := "lifecycle" Name "of" Name "." name "{" life-line* "}"
life-line   := ("states" | "initial" | "terminal") name ("," name)*
             | (state | "new") "->" state "by" Name ("when" string)?
             | "stay" state ("," state)* "by" Name
state       := name, and may hold hyphens: a state is a string literal ("up-to-date")

action      := "action" Name "on" Name "{" action-line* "}"
action-line := "by" actor ("," actor)*            actor := "user" | "provider" | "system" | role-name
             | "command" string
             | "input" name "?"? ":" Type
             | ("missing" | "invalid") "says" Expression
             | "refuse" Name "when" Expression "says" Expression
             | "sets" name ("," name)*
             | "emits" string ("," string)*

derive      := "derive" name "on" Name ":" Type "=" Expression

event       := "event" Name string "in" Type ("carries" Name)?
role        := "role" name string
use         := "use" Name ("(" name ")")? ("," Name ("(" name ")")?)* "from" string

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

variant     := "variant" Name ("backed by" Type)? "on" name "{" "singleton"? property* case* "}"
case        := "case" state property*
```

A declaration starts at the beginning of a line, outside any braces, with one of the nine keywords and a name. `derive` and `event` are one line; every other form runs to the first later line that holds only `}`. One statement per line. `//` comments are allowed. `Type` and `Expression` are ordinary Vibe and are checked by the Vibe compiler, on the same line you wrote them. In an expression, `it` is the object and `input` is the action's input. `export` before a keyword is accepted; every lowered declaration is exported either way.

## Forms, each beside what it lowers to

All examples are from `apps/server/src/ontology/t3code.onto` and its lowered `t3code.onto.vibe`.

### object

An object type: a thing with identity. Exactly one property is the `key`.

```onto
object RuntimeRequest backed by OrchestrationV2RuntimeRequest {
  key id: RuntimeRequestId
  status: "pending" | "resolved" | "expired" | "cancelled"
  resolvedAt: DateTime.Utc | null
  decision?: ProviderApprovalDecision | undefined
}
```

lowers, line for line, to

```vibe
export type RuntimeRequest = OrchestrationV2RuntimeRequest
type RuntimeRequest_id = Onto.Property<RuntimeRequest, "id", RuntimeRequestId>
type RuntimeRequest_status = Onto.Property<RuntimeRequest, "status", "pending" | "resolved" | "expired" | "cancelled">
type RuntimeRequest_resolvedAt = Onto.Property<RuntimeRequest, "resolvedAt", DateTime.Utc | null>
type RuntimeRequest_decision = Onto.OptionalProperty<RuntimeRequest, "decision", ProviderApprovalDecision | undefined>
```

`backed by` names an existing type, the way a Palantir object type is backed by a dataset. Each property becomes a compile-time check that the backing type has that property with a type that fits. If the contract drops `resolvedAt` or widens `status`, the build fails on that line of the `.onto` file.

Without `backed by`, the object lowers to a Vibe `schema` (an Effect `Schema.Struct` plus its type), and a `key` of type `string` gets a branded id:

```onto
object Board {
  key id: string
  title: string
}
```

```vibe
export const BoardId = Schema.String.pipe(Schema.brand("BoardId")); export type BoardId = typeof BoardId.Type; export schema Board {
  readonly id: BoardId
  readonly title: string
}
```

### shape

An interface: properties several object types share.

```onto
shape InThread {
  threadId: ThreadId
}

object Checkpoint backed by OrchestrationV2Checkpoint is InThread {
```

```vibe
export interface InThread {
  readonly threadId: ThreadId
}

export type Checkpoint = OrchestrationV2Checkpoint; type Checkpoint_is_InThread = Onto.Implements<Checkpoint, InThread>
```

Code written against `InThread` works on every object that `is InThread`.

### link

A relationship between two object types, stored as the `to` object's key in a property of the `from` object. It reads in both directions.

```onto
link RunThread {
  from Run many
  to Thread one
  via threadId
  forward thread "runs in"
  reverse runs "has"
}
```

```vibe
export function threadOfRun(from: Run, all: Iterable<Thread>): Thread | undefined { return Onto.findOne(all, (to) => to.id === from.threadId) }; export function runsOfThread(to: Thread, all: Iterable<Run>): ReadonlyArray<Run> { return Onto.findMany(all, (from) => from.threadId === to.id) }
```

Two typed traversal helpers, named `<forward>Of<From>` and `<reverse>Of<To>`. The comparison is type-checked, so a link between ids of different brands does not compile. `from … one` makes the reverse helper return one object or `undefined`.

### lifecycle

The states one property (or one derived value) of an object moves through, and the action that causes each move.

```onto
lifecycle RuntimeRequestStatus of RuntimeRequest.status {
  states pending, resolved, expired, cancelled
  initial pending
  terminal resolved, expired, cancelled
  new -> pending by OpenRuntimeRequest
  pending -> resolved by RespondToRuntimeRequest when "the user answers or decides"
  pending -> resolved by DismissUserInput when "the user dismisses a question the provider let go of"
  pending -> cancelled by CancelRuntimeRequest
  pending -> expired by ExpireRuntimeRequest
  stay resolved by DeliverRuntimeRequestResponse
}
```

lowers (on the first line; shown wrapped) to

```vibe
export const RuntimeRequestStatusStates = ["pending", "resolved", "expired", "cancelled"] as const
export type RuntimeRequestStatus = (typeof RuntimeRequestStatusStates)[number]
type RuntimeRequestStatus_matches_RuntimeRequest = Onto.Exact<RuntimeRequest["status"], RuntimeRequestStatus>
export type RuntimeRequestStatusAction = "OpenRuntimeRequest" | "RespondToRuntimeRequest" | "DismissUserInput" | "CancelRuntimeRequest" | "ExpireRuntimeRequest" | "DeliverRuntimeRequestResponse"
export function RuntimeRequestStatusMoves(state: RuntimeRequestStatus | "new"): Onto.Moves<RuntimeRequestStatusAction, RuntimeRequestStatus> { return match (state) {
  when "new": Onto.moves<RuntimeRequestStatusAction, RuntimeRequestStatus>({ OpenRuntimeRequest: ["pending"] });
  when "pending": Onto.moves<RuntimeRequestStatusAction, RuntimeRequestStatus>({ RespondToRuntimeRequest: ["resolved"], DismissUserInput: ["resolved"], CancelRuntimeRequest: ["cancelled"], ExpireRuntimeRequest: ["expired"] });
  when "resolved": Onto.moves<RuntimeRequestStatusAction, RuntimeRequestStatus>({ DeliverRuntimeRequestResponse: ["resolved"] });
  when "expired": Onto.moves<RuntimeRequestStatusAction, RuntimeRequestStatus>({  });
  when "cancelled": Onto.moves<RuntimeRequestStatusAction, RuntimeRequestStatus>({  });
} }
export function RuntimeRequestStatusIsTerminal(state: RuntimeRequestStatus): boolean { return match (state) { when "pending": false; when "resolved": true; when "expired": true; when "cancelled": true; } }
```

`Onto.Exact` fails to compile unless the lifecycle's states and the contract's states are the same set. The `match` has no default, and `RuntimeRequestStatus` is a closed union, so server code that matches on it stops compiling when a state is added and not handled.

`new -> state` marks the action that creates the object. `stay a, b by Action` says the action is valid in those states and does not move the object. `when "…"` tells two claims on one transition apart.

### action

The only way state changes. An action says who may run it, what it needs, when it is refused, what it changes and what it emits. The states it is valid in come from the lifecycle.

```onto
action RespondToRuntimeRequest on RuntimeRequest {
  by user
  command "runtime-request.respond"
  input requestId: RuntimeRequestId
  input decision?: ProviderApprovalDecision | undefined
  input feedback?: string | undefined
  missing says `Runtime request ${input.requestId} was not found.`
  invalid says `Runtime request ${input.requestId} is ${it.status}.`
  refuse NotResumable when it.responseCapability.type === "not_resumable" says it.responseCapability.reason
  refuse FeedbackNotAllowed when input.feedback !== undefined && (…) says "Feedback requires a live approval that supports it and a decline decision."
  sets status, resolvedAt, decision, feedback
  emits "runtime-request.updated", "node.updated", "turn-item.updated"
}
```

Each line lowers on its own line: an input to a type, `missing`/`invalid`/`refuse` to a small function, `sets` to a `Pick` of the object. The closing `}` becomes the decider:

```vibe
export type RespondToRuntimeRequestCause = "Missing" | "InvalidState" | "NotResumable" | "FeedbackNotAllowed"
type RespondToRuntimeRequest_input_requestId = { readonly requestId: RuntimeRequestId }
function RespondToRuntimeRequest_missing(input: RespondToRuntimeRequestInput): string { return `Runtime request ${input.requestId} was not found.` }
function RespondToRuntimeRequest_refuse_NotResumable(it: RuntimeRequest, input: RespondToRuntimeRequestInput): Onto.Refused<"RespondToRuntimeRequest", "NotResumable"> | undefined { return (it.responseCapability.type === "not_resumable") ? Onto.refused("RespondToRuntimeRequest", "NotResumable", it.responseCapability.reason) : undefined }
export type RespondToRuntimeRequestChanges = Pick<RuntimeRequest, "status" | "resolvedAt" | "decision" | "feedback">
export function decideRespondToRuntimeRequest(it: RuntimeRequest | undefined, input: RespondToRuntimeRequestInput): Onto.Decision<"RespondToRuntimeRequest", RuntimeRequest, RuntimeRequestStatus, RuntimeRequestStatus, RespondToRuntimeRequestCause> {
  if (it === undefined) return Onto.refused("RespondToRuntimeRequest", "Missing", RespondToRuntimeRequest_missing(input))
  const from = it.status
  const targets = RuntimeRequestStatusMoves(from).RespondToRuntimeRequest ?? []
  if (targets.length === 0) return Onto.refused("RespondToRuntimeRequest", "InvalidState", RespondToRuntimeRequest_invalid(it, input), it)
  return Onto.refusing(RespondToRuntimeRequest_refuse_NotResumable(it, input), it) ?? Onto.refusing(RespondToRuntimeRequest_refuse_FeedbackNotAllowed(it, input), it)
    ?? Onto.allowed({ action: "RespondToRuntimeRequest", object: it, from, targets, sets: ["status", "resolvedAt", "decision", "feedback"], emits: ["runtime-request.updated", "node.updated", "turn-item.updated"] })
}
```

A decider returns `Allowed` (the object, the state it is in, the states it may move to, the properties to set, the events to emit and the type of the event it builds) or `Refused` with a typed `cause` and a `message`. `Missing` and `InvalidState` are built in; an action that creates its object refuses with `AlreadyExists` instead. Refusals are tried in the order written.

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

#### The event an action builds

`emits` names events. The first one that `carries` the action's own object (see `event` below) is the event the action builds, and the closing `}` also lowers to its constructor:

```onto
action CancelQueuedRun on Run {
  …
  sets status, completedAt, queuePosition
  emits "run.updated"
}
```

```vibe
export function emitCancelQueuedRun<Env extends object>(
  allowed: Onto.Allowed<"CancelQueuedRun", Run, RunStatus, RunStatus, "run.updated">,
  change: { readonly status: "cancelled" } & Partial<Pick<Run, "completedAt" | "queuePosition">>,
  envelope: Env,
): Env & { readonly type: "run.updated"; readonly payload: Run } {
  return Onto.event(envelope, "run.updated", { ...allowed.object, ...change })
}
```

Three things are now true by construction. The event cannot be built without an `Allowed` decision, so the decider ran. `status` can only be a state this action moves to. `change` can only hold properties the action `sets`: setting anything else is a compile error on the call, and the fix is one word in the `.onto` file. `envelope` is whatever the caller's event needs besides type and payload (ids, time, routing); the result is checked against the application's event union where it is used.

An action that creates its object takes the whole new object instead of a change: `emitOpenTicket(allowed, made, envelope)`, where `made` must be in a state the lifecycle starts in.

When the server computes the whole payload itself, `allowed.builds` is the event type as a literal, and `Onto.event(envelope, allowed.builds, payload)` builds the event without repeating the name.

#### One decider per object for its commands

Every action with a `command` on one object also lowers, on the object's closing line, to a single decider chosen by the command's `type`:

```vibe
export type ThreadCommand = ({ readonly type: "thread.create" } & CreateThreadInput) | ({ readonly type: "thread.archive" } & ArchiveThreadInput) | …
export function decideThreadCommand(it: Thread | undefined, input: ThreadCommand): … {
  switch (input.type) { case "thread.create": return decideCreateThread(it, input); case "thread.archive": return decideArchiveThread(it, input); … }
}
```

The server hands it the command it received. A command type no action declares is not in `ThreadCommand`, so the call does not compile until the action is written.

### singleton

An object there is exactly one of, such as the app's own update state on one install. It has no key: write `singleton` as the first line of the body instead of a `key` property.

```onto
object DesktopUpdate backed by DesktopUpdateState {
  singleton
  enabled: boolean
  status: "disabled" | "idle" | "checking"
}
```

The object lowers as before. The description marks it `"singleton": true` and its `key` is `""`. A singleton with a `key` is refused, and so is a link that ends at a singleton: nothing needs to hold the key of the only one.

### variant

An object backed by a discriminated union, with one lifecycle state per union member. Use it when each state carries its own fields, so that no single object type can list them: `{ status: "idle" } | { status: "running", stage, … } | { status: "failed", message, … }`. `on` names the discriminant. Each `case` is one member; the property lines after it are that member's fields. Property lines before the first `case` (a `key`, say) are fields every member has. With `backed by`, the union is declared elsewhere (a contract) and the variant is checked against it; without it, the variant declares the union: `export type ServerUpdate = { readonly status: "idle" } | { readonly status: "running"; readonly stage: ServerUpdateStage; … } | …`.

```onto
variant ServerUpdate backed by ServerUpdateState on status {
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

lowers to the object (`export type ServerUpdate = ServerUpdateState`, with the discriminant checked like any property), plus, on the `variant` line and on each `case` line:

```vibe
export const ServerUpdateCases = ["idle", "running", "failed"] as const; export type ServerUpdateCase = (typeof ServerUpdateCases)[number]; type ServerUpdate_cases = Onto.Exact<ServerUpdate["status"], ServerUpdateCase>
export type ServerUpdateRunning = Extract<ServerUpdate, { readonly status: "running" }>; type ServerUpdateRunning_fields = Onto.Exact<keyof ServerUpdateRunning, "status" | "stage" | "fromVersion" | "targetVersion">; export function isServerUpdateRunning(it: ServerUpdate): it is ServerUpdateRunning { return it.status === "running" }; export function makeServerUpdateRunning(fields: Omit<ServerUpdateRunning, "status">): ServerUpdateRunning { return { ...fields, status: "running" } }
type ServerUpdateRunning_stage = Onto.Property<ServerUpdateRunning, "stage", ServerUpdateStage>
```

The member's type, guard and constructor are named after its state (`up-to-date` gives `…UpToDate`). Three compile-time checks keep the variant and the union equal: the cases are exactly the union's discriminant values; each member has exactly the fields its `case` lists, so a field added to the contract fails on that `case` line until it is declared; each field's type fits.

A variant is an object. Lifecycles, actions, links and derived values name it like any other. A lifecycle of its discriminant must list exactly its cases as states, one each. An action may `set` the discriminant, the fields before the first `case`, and any field every member has with the same type; a field only some members have is set by building the member with its `make…` constructor. `examples/job.onto` is a complete example.

### derive

A function: a value computed from an object, never stored.

```onto
derive presence on Thread: "active" | "archived" | "deleted" = it.deletedAt !== null ? "deleted" : it.archivedAt !== null ? "archived" : "active"
```

```vibe
export function presence(it: Pick<Thread, "deletedAt" | "archivedAt">): "active" | "archived" | "deleted" { return it.deletedAt !== null ? "deleted" : it.archivedAt !== null ? "archived" : "active" }
```

A derived value that reads its object only through `it.<property>` takes a `Pick` of those properties, so a client's projection that carries them (a feed row with a run's `status`, say) asks the same rule as the server. One that uses `it` whole, passing it to another function, takes the whole object.

A lifecycle may track a derived value (`lifecycle ThreadPresence of Thread.presence`), which is how a state that is spread over two nullable timestamps gets one state machine.

### event

One kind of event in the application's event union, and the object its payload is.

```onto
event RunUpdated "run.updated" in OrchestrationV2DomainEvent carries Run
event ProviderSessionDetached "provider-session.detached" in OrchestrationV2DomainEvent
```

```vibe
export type RunUpdated = Onto.EventOf<OrchestrationV2DomainEvent, "run.updated">; type RunUpdated_carries_Run = Onto.Carries<RunUpdated, Run>
export type ProviderSessionDetached = Onto.EventOf<OrchestrationV2DomainEvent, "provider-session.detached">
```

`Onto.EventOf` fails to compile when the union has no event of that type; `Onto.Carries` fails when its payload is not the object. Once a file declares any event, every name an action `emits` must be a declared event.

### What a lifecycle also lowers to: the step table

Not every state change starts as a command. A provider reports a session's new state, and the server stores it. For those, each lifecycle lowers to a step function:

```vibe
export function RunStatusStep(it: Run | undefined, to: RunStatus): Onto.Step<RunStatusAction, RunStatus | "new", RunStatus> { … }
```

It answers "which action moves this object to that state". The result is `Declared` with the action, or `Undeclared` with a message that names the declared moves: `Run has no declared move from completed to running. From completed: rolled_back by RollBackRun.`

### screen

One screen of an app: which objects it shows and which actions it offers. The form lives in `src/forms/web/` and is how an interface is tied to the ontology. A screen is usually written in its own file, which imports the lowered module of the ontology it refers to under an alias of its choosing (`import * as T3 from "@t3tools/contracts/ontology"`). The compiler is told which `.onto` file is behind the alias the way `translate` is: it finds an import of `./x.onto.vibe` beside the source by itself, and `uses` in `onto.config.json` (or `--uses T3=t3code.onto` for one file) names the others.

```
screen      := "screen" Name "{" screen-line* "}"
screen-line := "route" string
             | "shows" Name ("," Name)*
             | "offers" Name ("," Name)*
             | "omits" Name string
```

```onto
screen QueuedRuns {
  shows Run
  offers StartQueuedRun, EditQueuedRun, CancelQueuedRun
}
```

lowers, on the lines it occupied, to

```vibe
export type QueuedRunsObject = "Run"; export type QueuedRunsAction = "StartQueuedRun" | "EditQueuedRun" | "CancelQueuedRun"
type QueuedRuns_shows_Run = T3.Run
type QueuedRuns_offers_StartQueuedRun = typeof T3.decideStartQueuedRun; type QueuedRuns_offers_EditQueuedRun = typeof T3.decideEditQueuedRun; type QueuedRuns_offers_CancelQueuedRun = typeof T3.decideCancelQueuedRun
export const QueuedRuns = { name: "QueuedRuns", route: null, shows: ["Run"], offers: ["StartQueuedRun", "EditQueuedRun", "CancelQueuedRun"], decide: { StartQueuedRun: T3.decideStartQueuedRun, EditQueuedRun: T3.decideEditQueuedRun, CancelQueuedRun: T3.decideCancelQueuedRun } } as const
```

`T3` is the alias the file imports the used ontology as; lowering adds no import of its own. An object or action declared in the same file is referred to directly, and a name that two used ontologies both declare is refused. After the description the module also exports `screens`, the same facts as plain JSON.

A component asks its screen, never the object's state:

```ts
import { offer } from "@t3tools/onto/web"
const cancel = offer(Web.QueuedRuns.decide.CancelQueuedRun(run, { runId: run.id }))
<Button disabled={!cancel.enabled} title={cancel.reason ?? "Remove from queue"} />
```

`offer` turns a decision into `{ enabled, reason, cause }`: `reason` is the ontology's refusal message.

The compiler refuses, with the line and the valid choices:

| Rule | Example message |
| --- | --- |
| A screen that offers an undeclared action | ``screen Board offers `ClosTicket`, which is not a declared action. Actions a user may run: OpenTicket, CloseTicket.`` |
| A user action that no screen offers | ``action RenameTicket may be run by a user, and no screen offers it. Add `offers RenameTicket` to a screen that shows Ticket, or `omits RenameTicket "why"`.`` |
| An offer of an action only the provider or system may run | ``screen Board offers `AuditTicket`, which only system may run. A screen offers what a user may do.`` |
| An offer on an object the screen does not show | ``screen Board offers CloseTicket, which acts on Ticket, and does not show Ticket. Add `shows Ticket`.`` |

Also refused: a screen that shows nothing or shows an undeclared object; a name listed twice in one screen; a screen named like another declaration; an action both offered and omitted; `omits` without a reason or of something a user may not run. `omits Action "why"` is the one way to leave a user action out of an app, and it puts the reason in the source.

### role

A kind of actor beyond the built-in `user`, `provider` and `system`: a guest a thread's owner invited, a linked peer environment. One line, a lowercase name and one sentence that says who it is. An action names the roles that may run it with `by`, beside the built-in actors.

```onto
role guest "someone a thread's owner invited through a share link"

action SubmitGuestMessage on GuestShare {
  by guest
}
```

```vibe
export const guestRole = { name: "guest", says: "someone a thread's owner invited through a share link", may: ["RedeemGuestInvite", "UseGuestSession", "SubmitGuestMessage"] } as const
```

`may` lists every action whose `by` names the role, in declaration order. The description gains `roles` (absent when a file declares none), and `Onto.validActions(ontology, "GuestShare", "joined", "guest")` answers what a guest may do right now. The compiler refuses a `by` that names neither a built-in actor nor a declared role (the message lists both), a role named like a built-in actor, and a role that runs no action. The form lives in `src/forms/roles/`.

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

Objects declared in another `.onto` file, named so this file can link to them instead of declaring them again. One line; the path names the other `.onto` file.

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

```vibe
import type { Project, Thread } from "../ontology/t3code.onto.vibe"
```

A used object may be the `to` end of a link. Its key is `id`; write `Account(accountId)` for another key. The link helpers compare the key with the `via` property, so Vibe checks both against the real types. A used object cannot be the subject of a lifecycle or an action here: those belong to the file that declares it. Declaring an object and also using it is refused. The form lives in `src/forms/use/`.

### storage

Where an object is kept: the table, a column for each property, the primary key and the indexes. The `Name` is an object declared in the same file.

```onto
object OrchestrationCommandReceipt {
  key commandId: CommandId
  aggregateKind: "project" | "thread"
  commandType: string
  error: string | null
}

storage OrchestrationCommandReceipt in orchestration_command_receipts {
  column commandId TEXT
  column aggregateKind TEXT
  column commandType TEXT
  column error TEXT null
  index idx_orch_command_receipts_aggregate on aggregateKind, aggregateId
}
```

A column is named for its property in snake case unless `as` names it. `null` marks a nullable column, and it must agree with the property: a property whose type has `null` as a member needs `null`, and one without must not have it. Every property has exactly one column and every column names a property. The primary key is the object's `key` (an object may mark several properties `key`, a composite key, in their key order) unless `primary key` lists them. `unique credential` declares a table-level UNIQUE constraint; `unique index` declares a named unique index.

The first line lowers to the table's declared shape, and the closing line to the SQL for one row (from `apps/server/src/persistence/persistence.onto`):

```vibe
export const OrchestrationCommandReceiptTable = {"object":"OrchestrationCommandReceipt","table":"orchestration_command_receipts","columns":[{"property":"commandId","column":"command_id","type":"TEXT","nullable":false,"primaryKey":true}, …],"primaryKey":["command_id"],"indexes":[…],"withoutRowid":false} as const

export type OrchestrationCommandReceiptRow = typeof OrchestrationCommandReceipt.Encoded; export type OrchestrationCommandReceiptKey = Pick<OrchestrationCommandReceiptRow, "commandId">; export function insertOrchestrationCommandReceipt(sql: SqlClient.SqlClient, row: OrchestrationCommandReceiptRow) { … }; export function upsertOrchestrationCommandReceipt(…) { … }; export function insertOrchestrationCommandReceiptIfAbsent(…) { … }; export function findOrchestrationCommandReceipt(sql: SqlClient.SqlClient, key: OrchestrationCommandReceiptKey) { … }; export function deleteOrchestrationCommandReceipt(…) { … }
```

`upsert` updates every non-key column on a key conflict; `insert…IfAbsent` returns the key when it inserted and nothing when the row was there; `find` selects every column under its property's name. An object without `backed by` is a schema, and its rows are written in the schema's encoded form, the form `SqlSchema` passes to `execute`. The file must import `* as SqlClient from "effect/sql/SqlClient"`.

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

### projection

Which events update a read model, and how.

```onto
projection ThreadProjection of OrchestrationV2ThreadProjection from OrchestrationV2DomainEvent {
  touch = { ...it, thread: { ...it.thread, updatedAt: event.occurredAt }, updatedAt: event.occurredAt }
  on "thread.visited", "thread.marked-unread" = { ...it, thread: event.payload }
  on "node.updated" = { ...base, nodes: upsertById(base.nodes, event.payload) }
  on "checkpoint.rollback-requested" = base
}
```

lowers, line for line, to

```vibe
export function applyThreadProjection(it: OrchestrationV2ThreadProjection, event: OrchestrationV2DomainEvent): OrchestrationV2ThreadProjection {
  const base: OrchestrationV2ThreadProjection = { ...it, thread: { ...it.thread, updatedAt: event.occurredAt }, updatedAt: event.occurredAt }
  switch (event.type) { case "thread.visited": case "thread.marked-unread": return { ...it, thread: event.payload }
  case "node.updated": return { ...base, nodes: upsertById(base.nodes, event.payload) }
  case "checkpoint.rollback-requested": return base
} }; export const ThreadProjectionEvents = ["thread.visited", "thread.marked-unread", "node.updated", "checkpoint.rollback-requested"] as const
```

In an expression, `it` is the read model before the event, `base` is the result of `touch` (declared before the first `on`), and `event` is narrowed to the types its line names. The switch has no default and the function returns the read model, so an event type no line handles fails to compile on the projection's first line, and a type the event union lacks fails on its `on` line. An event type handled twice is refused by onto. `<Name>Events` lists the handled types in order.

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

### translate and provider

What a coding agent's adapter sends, and what each thing it sends does to an ontology. Both forms live in their own file and read another ontology through an ordinary Vibe import of its lowered module; `in T3` names that import. From `packages/provider-core/src/server/providers.onto`:

```onto
import type { ProviderAdapterV2Event } from "@t3tools/provider-core/server/ProviderAdapter"
import * as T3 from "../ontology/t3code.onto.vibe"

translate ProviderEvent of ProviderAdapterV2Event in T3 {
  "provider_session.updated" moves ProviderSession with providerSession
  "provider_turn.updated" moves ProviderTurn with providerTurn causes BeginRun
  "node.updated" records ExecutionNode with node
  "command_output.delta" ignores "live output goes to the command output hub and is never stored"
  "turn.terminal" causes CompleteRun, FailRun
}

provider Codex {
  driver "codex"
  speaks ProviderEvent
  sends "provider_turn.updated", "node.updated", "command_output.delta", "turn.terminal"
}
```

```
translate   := "translate" Name "of" Type "in" Alias "{" rule* "}"
rule        := string ("moves" | "records") Name "with" name ("causes" Name ("," Name)*)?
             | string "causes" Name ("," Name)*
             | string "ignores" string
provider    := "provider" Name "{" ("driver" string | "speaks" Name | "sends" string ("," string)*)* "}"
```

One line per event. `moves` says the event carries a snapshot of an object with a lifecycle, and the snapshot's state decides the action; `records` stores a snapshot of an object without deciding a move; `causes` names further actions the event leads to; `ignores` says why the event changes nothing. It lowers to:

```vibe
export type ProviderEventType = "provider_session.updated" | "provider_turn.updated" | …; type ProviderEvent_maps_every_event = Onto.Exact<ProviderAdapterV2Event["type"], ProviderEventType>
type ProviderEvent_ProviderTurnUpdated_carries_ProviderTurn = Onto.Exact<Extract<ProviderAdapterV2Event, { readonly type: "provider_turn.updated" }>["providerTurn"], T3.ProviderTurn>; export const decideProviderTurnUpdatedActions: ReadonlyArray<T3.ProviderTurnStatusAction> = ["OpenProviderTurn", …]; export function decideProviderTurnUpdated(stored: T3.ProviderTurn | undefined, next: T3.ProviderTurn): Onto.EventMove<T3.ProviderTurnStatusAction, T3.ProviderTurnStatus> { … }
export const ProviderEvent: { readonly [E in ProviderEventType]: Onto.EventRule } = {"provider_turn.updated":{"does":"moves","object":"ProviderTurn","field":"providerTurn","causes":["OpenProviderTurn", …, "BeginRun"],"reason":null}, …}
export const CodexProvider: Onto.ProviderDeclaration<ProviderEventType> = { name: "Codex", driver: "codex", speaks: "ProviderEvent", sends: Codex_sends }
```

A `decide<Event>` decider takes the stored object (`undefined` before it exists, which is the state `new`) and the snapshot, and returns `Unchanged` when the state is the same, `Moved` with the provider action of the lifecycle that makes the move, or `Refused` with cause `NoMove` and a message that names what a provider may do from there. `ProviderEvent["provider_turn.updated"]` answers "what does a provider sending this do".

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

## Contract forms: wire, message and api

Three more forms declare what crosses the wire. They live in `src/forms/contracts/` and are used by `packages/contracts/src/orchestrationV2Objects.onto`. A file that declares none of them lowers exactly as before.

```
wire        := "wire" Name "{" field* "}"
field       := name "?"? ":" WireType ("::" detail ("," detail)*)?
message     := "message" Name "in" Name ("over" Name)? "{" message-line* "}"
message-line:= "type" string ("," string)* | "carries" WireType | "about" Name | field
api         := "api" Name "over" channel "{" api-line* "}"      channel := "websocket" | "http" | "ipc"
api-line    := "to" name ("," name)*
             | "call" string ("runs" Name ("," Name)*)? ("takes" WireType)? ("returns" WireType)?
             | "read" string ("of" Name)? ("takes" WireType)? ("returns" WireType)?
             | "stream" string "of" Name ("takes" WireType)?
```

### wire

A struct that crosses the wire. The declaration is the schema: there is no hand-written `Schema.Struct` beside it.

```onto
wire OrchestrationV2RuntimeRequest {
  id: RuntimeRequestId
  providerTurnId: ProviderTurnId | null
  kind: ProviderRequestKind | "dynamic_tool_call" | "user_input" | "auth_refresh"
  status: "pending" | "resolved" | "expired" | "cancelled"
  responseCapability: { type: "live", providerSessionId: ProviderSessionId, supportsFeedback?: boolean } | { type: "message" }
  createdAt: DateTime.Utc
  feedback?: string
}
```

lowers, line for line, to

```vibe
export const OrchestrationV2RuntimeRequest = Schema.Struct({
  id: RuntimeRequestId,
  providerTurnId: Schema.NullOr(ProviderTurnId),
  kind: Schema.Union([ProviderRequestKind, Schema.Literals(["dynamic_tool_call", "user_input", "auth_refresh"])]),
  status: Schema.Literals(["pending", "resolved", "expired", "cancelled"]),
  responseCapability: Schema.Union([Schema.Struct({ type: Schema.Literal("live"), providerSessionId: ProviderSessionId, supportsFeedback: Schema.optional(Schema.Boolean) }), Schema.Struct({ type: Schema.Literal("message") })]),
  createdAt: Schema.DateTimeUtc,
  feedback: Schema.optional(Schema.String),
}); export type OrchestrationV2RuntimeRequest = typeof OrchestrationV2RuntimeRequest.Type
```

A wire type is written as a type and read as a schema:

| You write | It lowers to |
| --- | --- |
| `string`, `number`, `boolean`, `unknown` | `Schema.String`, `Schema.Number`, `Schema.Boolean`, `Schema.Unknown` |
| `DateTime.Utc` | `Schema.DateTimeUtc` |
| `"a"`, `"a" \| "b"` | `Schema.Literal("a")`, `Schema.Literals(["a", "b"])` |
| `T \| null`, `T \| undefined` | `Schema.NullOr(T)`, `Schema.UndefinedOr(T)` |
| `A \| B` | `Schema.Union([A, B])`; literals among the members are gathered into one `Schema.Literals`, after the others |
| `T[]` | `Schema.Array(T)` |
| `{ a: T, b?: U }` | `Schema.Struct({ a: T, b: Schema.optional(U) })` |
| `name?: T` | `name: Schema.optional(T)` |
| anything else | itself: the name of a schema in scope, or any schema expression |

Schema detail follows `::`, comma separated, and applies in the order written:

| Detail | It adds |
| --- | --- |
| `int` | `.check(Schema.isInt())` |
| `min 0`, `max 10` | `.check(Schema.isGreaterThanOrEqualTo(0))`, `.check(Schema.isLessThanOrEqualTo(10))` |
| `nonEmpty`, `minLength 2`, `maxLength 64` | `.check(Schema.isMinLength(1))`, `.check(Schema.isMinLength(2))`, `.check(Schema.isMaxLength(64))` |
| `pattern /^[a-z]+$/` | `.check(Schema.isPattern(/^[a-z]+$/))` |
| `brand "EventId"` | `.pipe(Schema.brand("EventId"))` |

So `id: string :: nonEmpty, maxLength 64, brand "EventId"` is a branded, bounded string. Field order is wire order: the encoded object writes its keys in the order the fields are declared.

### message

One tagged member of a wire union: an event, or a command. `in` names the union, `over` names a `wire` whose fields every member starts with. A message either `carries` a payload or declares its own fields.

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

```vibe
export const RunChanged = Schema.Struct({ ...EventBase.fields, type: Schema.Literals(["run.created", "run.updated"]), payload: Run,
}); export type RunChanged = typeof RunChanged.Type
export const RunDeleted = Schema.Struct({ ...EventBase.fields, type: Schema.Literal("run.deleted"),
  runId: RunId,
}); export type RunDeleted = typeof RunDeleted.Type; export const RunEvent = Schema.Union([RunChanged, RunDeleted]); export type RunEvent = typeof RunEvent.Type
```

The union is written once, on the closing line of its last member, with the members in the order declared. `about` records which object the message is about, for the description.

`message` and the one-line `event` form (above) are different things. `event` types one member of a union that is written somewhere else; `message` is where the union's schema is written.

### api

What clients may reach, to whom it is offered and over which channel.

```onto
api RunApi over websocket {
  to owner, guest
  call "runs.dispatch" runs CancelQueuedRun takes RunCommand
  read "runs.get" of Run takes { id: RunId } returns Run
  stream "runs.subscribe" of RunEvent
}
```

```vibe
export const RunApi = { name: "RunApi", channel: "websocket", audience: ["owner", "guest"], entries: [{ kind: "call", method: "runs.dispatch", runs: ["CancelQueuedRun"], of: null }, …] } as const; export type RunApiMethod = (typeof RunApi)["entries"][number]["method"]
```

`RunApiMethod` is the closed union of method names. The description records every entry with its `takes` and `returns`, so a client can ask which actions an api exposes. The api form does not build the RPC group yet: see Limits.

### What the contract forms refuse

| Rule | Example message |
| --- | --- |
| A message with no wire type | ``message A has no wire type. Add `type "object.verb"`.`` |
| Two messages of one union claiming one type | ``message B and A both claim `a.b` in U. One wire type belongs to one message.`` |
| Messages of one union over different bases | ``message B is in U over `Other`, but A is over `Base`. Every message of a union shares one base.`` |
| An unknown schema detail | `` `shiny` is not a schema detail. Use int, min <n>, max <n>, nonEmpty, minLength <n>, maxLength <n>, pattern /<regex>/, brand "<Name>", separated by commas.`` |
| An api over an unknown channel | ``api A is over `carrier`, which is not a channel. Channels: websocket, http, ipc.`` |
| An api with no audience | ``api A does not say who may use it. Add `to <audience>, …`.`` |
| A call that runs an undeclared action | ``call "x" runs `Close`, which is not a declared action. Actions: none.`` |
| A stream that is not of a declared message union | ``stream "x" must be `of` a message union declared here. Message unions: none.`` |

Also refused: a field declared twice; a name used by two of wire, message, message union, api or object; a method exposed twice; `runs` on a read or a stream; a read `of`, or a message `about`, something not declared in the file.

## The description

After the last line, the lowered module exports `ontology`, a plain JSON value of type `Onto.Description`: every object with its properties, key, lifecycle, actions and derived values; every link; every lifecycle with its transitions; every action with who may run it, its command, inputs, the states it is valid in, its refusal causes, what it sets and what it emits. `Onto.validActions(ontology, "RuntimeRequest", "pending", "user")` answers "what may a user do to this object right now". `onto describe` writes the same JSON to a file.

## What the compiler refuses

Every error is `file:line: message`, and the message names the valid choices. All errors are reported at once.

| Rule                                                         | Example message                                                                                                                                                        |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A link to an undeclared object                               | ``link TicketBoard points at `Bord`, which is not a declared object. Objects: Ticket.``                                                                                |
| An action that sets a property the object does not have      | ``action Close sets `state`, which Ticket does not have. Ticket has id, status.``                                                                                      |
| A transition from or to an undeclared state                  | ``lifecycle S moves to `closd`, which is not one of its states. States: open, closed.``                                                                                |
| A state nothing reaches                                      | ``lifecycle S has state `archived`, which nothing reaches. Add `<state> -> archived by <Action>`, list it under `initial`, or remove it.``                             |
| An action no lifecycle uses                                  | ``action Close is used by no lifecycle, so nothing says when it is valid. Add `<state> -> <state> by Close` or `stay <states> by Close` to a lifecycle of Ticket: S.`` |
| An action that emits an undeclared event                     | ``action OpenTicket emits `ticket.opend`, which is not a declared event. Events: ticket.opened, ticket.closed, audit.written.``                                        |
| An event that carries an undeclared object                   | ``event TicketOpened carries `Tiket`, which is not a declared object. Objects: Ticket.``                                                                               |
| A property with no column, or a column with no property | ``storage Ticket keeps no column for `note`. Every property of Ticket needs `column <property> <type>`.`` |
| A column whose nullability differs from its property | ``column note is NOT NULL, but Ticket.note is `string | null`, which holds null. Write `column note TEXT null`.`` |
| An event a projection handles twice | ``projection P already handles "a" on line 2. An event updates a read model one way.`` |
| Two claims on one transition with nothing to tell them apart | ``lifecycle S: Close (line 8) and Resolve both claim `open -> closed` with nothing to tell them apart. Give each a different `when "condition"`.``                     |

Also refused: two actions on one object that run the same `command` (the command decider would pick only the first); an object with no key that is not a `singleton` (an object may have several keys, a composite key), or a singleton with a key; a link to an object whose key is composite; a link that ends at a singleton; a variant with no `case`, a duplicate case, a key inside a case, or a field named like its discriminant; a lifecycle of the discriminant of a variant whose states are not exactly its cases; a duplicate name; a link whose `via` property the `from` object lacks; a link that ends at `many`; a lifecycle of an undeclared object or property; a move out of a terminal state; an action on an undeclared object; an action with no `by`; an action used by two lifecycles; an action that both creates and changes; a `derive` on an undeclared object; an object that `is` a shape without having its properties; an unknown statement in any form (the message lists the valid ones).

Type errors inside `Type` and `Expression` text come from `vibe`, with the `.onto` line number, because lowered code keeps its line.

## Lowering guarantees

- Line N of the lowered `.vibe` is line N of the `.onto`. The description and the runtime import are appended after the last line.
- Lines outside a declaration are not changed.
- The runtime module is `@t3tools/onto/runtime` by default; `--runtime` changes it.
- The lowered file is generated and ignored by git. Nobody runs `onto compile` by hand: every script that reads sources lowers first (see [Tooling](#tooling)).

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

## Limits

- A declaration body is line-based: one statement per line, and the body ends at the first line that is only `}`.
- A link holds one key. Model many-to-many as an object with two links.
- One ontology per file. Three forms refer across files: `use` links to another file's objects, `translate` reads the ontology it names with `in`, and `screen` reads the ontologies behind the aliases its file imports (`uses`). Lifecycles and actions stay with the file that declares the object.
- `api` records the surface and its typed method names. It does not lower to an RPC group, and its `takes` and `returns` types are recorded, not checked.
- A wire field is one line, so a struct too long for one line belongs in its own `wire`.
- Vibe has no loader hook for project file types, so the lowered `.onto.vibe` file is written next to the source. It is generated on demand and never committed; other modules import `./x.onto.vibe`. VIP-83 (`docs/design/vips/0083-project-file-types.md` on vibelang `alpha/t3-ontology`) proposes the hook.
- An action builds one event: the first it emits that carries its object. The other events it emits (a node or a turn item that changes with it) are still built by the server.

## Tooling

A `.onto` file is compiled in place. `onto.config.json` at the repository root names the directories that hold sources (`include`), the paths that are skipped (`exclude`) and the sources that import a runtime module other than `@t3tools/onto/runtime` (`runtime`). Every command finds that file from the directory it runs in.

| Command                                    | What it does                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `onto compile --all`                       | Lowers every source beside itself as `x.onto.vibe`. Writes a file only when its text changes, and removes a lowered file whose source is gone. Exit code 1 with `file.onto:line: message` for each problem.                                                                                                                                                             |
| `onto compile --all --watch`               | The same, again each time a `.onto` file changes.                                                                                                                                                                                                                                                                                                                       |
| `onto check --all`                         | The ontology rules, without writing.                                                                                                                                                                                                                                                                                                                                    |
| `onto fmt --all`, `onto fmt --check --all` | Formats the declaration forms: the header on one line with single spaces, one statement per line indented two spaces, the closing brace in the first column, no trailing whitespace. The expression of a one-line `derive` or `event` is not touched. Lines outside a form are Vibe and are formatted as `vibelang-format` formats a `.vibe` file (each form is held in place while they are). `--check` writes nothing and exits 1 naming the files that would change. |
| `onto run [--watch] -- <command>`          | Lowers every source, then runs the command. Each line the command prints about `x.onto.vibe` is rewritten to name `x.onto`; the line number is the same, because lowering keeps lines, and a line past the end of the source (the appended description) becomes its last line. The exit code is the command's.                                                          |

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

`editor/` holds a TextMate grammar (`source.onto`, which embeds `source.vibe`), a language configuration and a VS Code extension manifest. [pipeline.md](pipeline.md) lists every check the repository runs, its command and its result.
