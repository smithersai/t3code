# The onto language

onto is a superset of [Vibe](https://vibelang.sh). A `.onto` file is a Vibe module plus six declaration forms for a domain's ontology: `object`, `shape`, `link`, `lifecycle`, `action` and `derive`. The compiler (`src/compiler/`, written in Vibe) lowers each form to typed Vibe on the lines the form occupied and leaves every other line alone. `vibe` then type-checks the result.

The model is Palantir's ontology: object types with properties and a key, link types read in both directions, action types that are the only way state changes and that say who may run them and when, functions for derived values, and interfaces for shared shapes.

## Grammar

```
file        := (declaration | vibe-line)*
declaration := object | shape | link | lifecycle | action | derive

object      := "object" Name ("backed by" Type)? ("is" Name ("," Name)*)? "{" property* "}"
shape       := "shape" Name "{" property* "}"
property    := "key"? name "?"? ":" Type

link        := "link" Name "{" link-line* "}"
link-line   := ("from" | "to") Name ("one" | "many")
             | "via" path
             | ("forward" | "reverse") name string

lifecycle   := "lifecycle" Name "of" Name "." name "{" life-line* "}"
life-line   := ("states" | "initial" | "terminal") name ("," name)*
             | (name | "new") "->" name "by" Name ("when" string)?
             | "stay" name ("," name)* "by" Name

action      := "action" Name "on" Name "{" action-line* "}"
action-line := "by" actor ("," actor)*            actor := "user" | "provider" | "system"
             | "command" string
             | "input" name "?"? ":" Type
             | ("missing" | "invalid") "says" Expression
             | "refuse" Name "when" Expression "says" Expression
             | "sets" name ("," name)*
             | "emits" string ("," string)*

derive      := "derive" name "on" Name ":" Type "=" Expression
```

A declaration starts at the beginning of a line, outside any braces, with one of the six keywords and a name. Every form but `derive` runs to the first later line that holds only `}`. One statement per line. `//` comments are allowed. `Type` and `Expression` are ordinary Vibe and are checked by the Vibe compiler, on the same line you wrote them. In an expression, `it` is the object and `input` is the action's input. `export` before a keyword is accepted; every lowered declaration is exported either way.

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
  if (targets.length === 0) return Onto.refused("RespondToRuntimeRequest", "InvalidState", RespondToRuntimeRequest_invalid(it, input))
  return RespondToRuntimeRequest_refuse_NotResumable(it, input) ?? RespondToRuntimeRequest_refuse_FeedbackNotAllowed(it, input)
    ?? Onto.allowed({ action: "RespondToRuntimeRequest", object: it, from, targets, sets: ["status", "resolvedAt", "decision", "feedback"], emits: ["runtime-request.updated", "node.updated", "turn-item.updated"] })
}
```

A decider returns `Allowed` (the object, the state it is in, the states it may move to, the properties to set and the events to emit) or `Refused` with a typed `cause` and a `message`. `Missing` and `InvalidState` are built in; an action that creates its object refuses with `AlreadyExists` instead. Refusals are tried in the order written. The decider does not build the events: the server does, with the data it has.

### derive

A function: a value computed from an object, never stored.

```onto
derive presence on Thread: "active" | "archived" | "deleted" = it.deletedAt !== null ? "deleted" : it.archivedAt !== null ? "archived" : "active"
```

```vibe
export function presence(it: Thread): "active" | "archived" | "deleted" { return it.deletedAt !== null ? "deleted" : it.archivedAt !== null ? "archived" : "active" }
```

A lifecycle may track a derived value (`lifecycle ThreadPresence of Thread.presence`), which is how a state that is spread over two nullable timestamps gets one state machine.

## The description

After the last line, the lowered module exports `ontology`, a plain JSON value of type `Onto.Description`: every object with its properties, key, lifecycle, actions and derived values; every link; every lifecycle with its transitions; every action with who may run it, its command, inputs, the states it is valid in, its refusal causes, what it sets and what it emits. `Onto.validActions(ontology, "RuntimeRequest", "pending", "user")` answers "what may a user do to this object right now". `onto describe` writes the same JSON to a file.

## What the compiler refuses

Every error is `file:line: message`, and the message names the valid choices. All errors are reported at once.

| Rule | Example message |
| --- | --- |
| A link to an undeclared object | ``link TicketBoard points at `Bord`, which is not a declared object. Objects: Ticket.`` |
| An action that sets a property the object does not have | ``action Close sets `state`, which Ticket does not have. Ticket has id, status.`` |
| A transition from or to an undeclared state | ``lifecycle S moves to `closd`, which is not one of its states. States: open, closed.`` |
| A state nothing reaches | ``lifecycle S has state `archived`, which nothing reaches. Add `<state> -> archived by <Action>`, list it under `initial`, or remove it.`` |
| An action no lifecycle uses | ``action Close is used by no lifecycle, so nothing says when it is valid. Add `<state> -> <state> by Close` or `stay <states> by Close` to a lifecycle of Ticket: S.`` |
| Two claims on one transition with nothing to tell them apart | ``lifecycle S: Close (line 8) and Resolve both claim `open -> closed` with nothing to tell them apart. Give each a different `when "condition"`.`` |

Also refused: an object without exactly one key; a duplicate name; a link whose `via` property the `from` object lacks; a link that ends at `many`; a lifecycle of an undeclared object or property; a move out of a terminal state; an action on an undeclared object; an action with no `by`; an action used by two lifecycles; an action that both creates and changes; a `derive` on an undeclared object; an object that `is` a shape without having its properties; an unknown statement in any form (the message lists the valid ones).

Type errors inside `Type` and `Expression` text come from `vibe`, with the `.onto` line number, because lowered code keeps its line.

## Lowering guarantees

- Line N of the lowered `.vibe` is line N of the `.onto`. The description and the runtime import are appended after the last line.
- Lines outside a declaration are not changed.
- The runtime module is `@t3tools/onto/runtime` by default; `--runtime` changes it.
- The lowered file is generated. Change the `.onto` file and run `onto compile`.

## Limits

- A declaration body is line-based: one statement per line, and the body ends at the first line that is only `}`.
- A link holds one key. Model many-to-many as an object with two links.
- One ontology per file; declarations do not refer across files.
- Vibe has no loader hook for project file types, so the lowered `.onto.vibe` file is written next to the source and committed.
