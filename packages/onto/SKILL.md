---
name: onto
description: Read and write onto ontologies (.onto files), a Vibe superset that declares a domain's objects, links, lifecycles and actions and lowers them to typed Vibe. Use for any .onto file, for packages/contracts/src/ontology/t3code.onto, and before adding a state, an action, a command guard or a hand-built event to T3 Code's orchestrator.
---

# onto

onto is Vibe plus eighteen declaration forms. A `.onto` file says what exists in a domain (objects), how the things relate (links), what states they move through (lifecycles), what may change them and who may do it (actions), what is computed from them (derive) and what is recorded when something happens (events). Further forms declare the edges of the app: wire contracts, storage, provider adapters and screens. The compiler lowers each form to typed Vibe on the same lines. Everything else in the file is ordinary Vibe; read the Vibe skill before writing any.

The full reference is [docs/language.md](docs/language.md): one grammar, and one section per form with a real declaration, what it lowers to and what the compiler refuses.

## Where the ontologies are

| File                                                                                                                   | Declares                                                                                                                                              |
| ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/contracts/src/ontology/t3code.onto`                                                                          | The shared ontology: projects, threads, runs, requests, sessions, checkpoints, subagents. Import its lowered module as `@t3tools/contracts/ontology`. |
| `packages/contracts/src/orchestrationV2Objects.onto`                                                                   | Wire schemas (`wire`).                                                                                                                                |
| `apps/server/src/provider/providers.onto`                                                                              | What each provider event does (`translate`, `provider`).                                                                                              |
| `apps/server/src/persistence/persistence.onto`, `apps/server/src/orchestration-v2/{projections,outbox}.onto`           | Tables and read models (`storage`, `projection`).                                                                                                     |
| `apps/server/src/{auth,guest,peer,project,preview,scheduledTasks}/*.onto`                                              | Each area's own objects, roles and actions.                                                                                                           |
| `apps/web/src/ontology/web.onto`                                                                                       | What each screen shows and offers (`screen`).                                                                                                         |
| `apps/desktop/src/**/*.onto`, `packages/client-runtime/src/ontology/*.onto`, `infra/relay/src/environments/relay.onto` | Desktop, client and relay state (`singleton`, `variant`).                                                                                             |

A lowered `x.onto.vibe` is generated beside its source by every script that reads sources. Git ignores it. Never edit or commit one.

## Before you change behavior, ask the ontology

```sh
O="node packages/onto/bin/onto.mjs"          # from the repository root
F=packages/contracts/src/ontology/t3code.onto
$O check --all                               # is every ontology sound?
$O explain $F RuntimeRequest                 # one object, action, lifecycle, link or derived value, in sentences
$O can $F RespondToRuntimeRequest resolved   # is this action valid in this state? exit 2 when not
$O describe $F                               # the whole ontology as JSON
$O doc $F                                    # the whole ontology as Markdown tables
$O graph $F --out packages/onto/docs/t3code-ontology.svg
$O compile --all                             # lowers every .onto file in place (scripts do this for you)
$O fmt --all                                 # formats the forms and the Vibe lines; --check only reports
$O run -- vibelang --noEmit                  # any tool, with its reports rewritten to the .onto file, line and column
```

At run time the same facts are in `Ontology.ontology` (type `Onto.Description`). `Onto.validActions(Ontology.ontology, "Run", "queued", "user")` lists what a user may do to a queued run.

## The forms

Same order as [docs/language.md](docs/language.md). Each name links to its section.

| Form                                        | Declares                                                                                                                                                                                     | You get to call                                                                                                                               |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| [`object`](docs/language.md#object)         | A thing with identity, one `key` or several (a composite key), usually `backed by` a contract type                                                                                           | `Ontology.Run`; a compile error when the contract and the property disagree                                                                   |
| [`shape`](docs/language.md#shape)           | Properties several objects share (`is InThread`)                                                                                                                                             | `Ontology.InThread`                                                                                                                           |
| [`link`](docs/language.md#link)             | A relationship stored as a key, read both ways                                                                                                                                               | `threadOfRun(run, threads)`, `runsOfThread(thread, runs)`                                                                                     |
| [`lifecycle`](docs/language.md#lifecycle)   | The states of one property and the action behind each move                                                                                                                                   | `RunStatus`, `RunStatusStates`, `RunStatusMoves(state)`, `RunStatusIsTerminal(state)`, `RunStatusStep(run, to)`                               |
| [`action`](docs/language.md#action)         | Who may change an object, with what input and which facts the caller supplies (`given`), when it is refused, what it sets and emits, and over which `rpc` method with which `requires` scope | `decide<Action>(it, input)`, `emit<Action>(allowed, change, envelope)`, `decide<Object>Command(it, command)`, `<Action>Requires`, `rpcScopes` |
| [`derive`](docs/language.md#derive)         | A computed value, never stored                                                                                                                                                               | `isAnswerable(request)`; takes a `Pick` of what it reads                                                                                      |
| [`event`](docs/language.md#event)           | One member of the event union and the object it carries                                                                                                                                      | `Ontology.RunUpdated`; makes `emit<Action>` exist                                                                                             |
| [`role`](docs/language.md#role)             | An actor beyond `user`, `provider`, `system`                                                                                                                                                 | `guestRole.may`, `Onto.validActions(…, "guest")`                                                                                              |
| [`use`](docs/language.md#use)               | Objects of another `.onto` file, to link to                                                                                                                                                  | a type import                                                                                                                                 |
| [`singleton`](docs/language.md#singleton)   | An object there is one of; no key                                                                                                                                                            | the object's type                                                                                                                             |
| [`variant`](docs/language.md#variant)       | An object that is a discriminated union, one `case` per member                                                                                                                               | `ServerUpdateRunning`, `isServerUpdateRunning(it)`, `makeServerUpdateRunning(fields)`                                                         |
| [`wire`](docs/language.md#wire)             | A struct that crosses the wire                                                                                                                                                               | the `Schema.Struct` and its type, under the wire's name                                                                                       |
| [`message`](docs/language.md#message)       | One tagged member of a wire union                                                                                                                                                            | the member schema and the union schema                                                                                                        |
| [`api`](docs/language.md#api)               | What clients may reach, for whom, over which channel                                                                                                                                         | `RunApi`, `RunApiMethod`                                                                                                                      |
| [`storage`](docs/language.md#storage)       | The table that keeps an object: columns, a JSON `document`, `given` and `from` columns, partial and expression indexes                                                                       | `<Object>Table`, `insert`/`upsert`/`insert…IfAbsent`/`find`/`delete<Object>(sql, …)`, `encode<Object>Row`                                     |
| [`projection`](docs/language.md#projection) | How events fold into a read model; with `effect (…)`, the effect each event runs on tables                                                                                                   | `apply<Name>(it, event)` or `apply<Name>(…parameters, event)`, `<Name>Events`                                                                 |
| [`translate`](docs/language.md#translate)   | What each provider event does to the ontology and how it is stored (`as`, `at`, `through`)                                                                                                   | `decide<Event>(stored, next)`, `ProviderEvent["…"]`, `translate<Name>(event, on)`                                                             |
| [`provider`](docs/language.md#provider)     | One adapter: its driver and the events it sends                                                                                                                                              | `CodexProvider`                                                                                                                               |
| [`screen`](docs/language.md#screen)         | Where a screen is (`route`), what it shows and offers                                                                                                                                        | `Web.QueuedRuns.decide.CancelQueuedRun(run, input)`, `offer(decision)`                                                                        |

An action, in full:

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

and the line that makes it valid, in the lifecycle of `Run.status`:

```onto
  queued -> cancelled by CancelQueuedRun when "the user removes it from the queue"
```

## Decide, then build

A decider returns `{ _tag: "Allowed", object, from, targets, sets, emits, builds }` or `{ _tag: "Refused", action, cause, message, object? }`. A refusal of an object that exists carries that object, typed, so you do not read it again; `Missing` and `AlreadyExists` have none. `cause` is a closed union (`"Missing" | "InvalidState"` plus the action's `refuse` causes); `match` on it without a default. `emit<Action>` needs the `Allowed`, takes only a state the action moves to, and takes only properties the action `sets`.

In a command handler of `apps/server/src/orchestration-v2/Orchestrator.vibe`, `allow(command, decision)` returns the `Allowed` or fails the command with the decider's message:

```vibe
yield* emitEvent(
  Ontology.emitHoldQueuedRun(
    yield* allow(input.command, Ontology.decideHoldQueuedRun(run, {})),
    { queueHeld: true },
    { threadId: thread.id, runId: run.id, providerInstanceId: run.providerInstanceId, occurredAt: input.now },
  ),
)
```

Outside a command (shutdown, recovery, deletion), use `apps/server/src/ontology/decided.vibe`: `declared(decision)` returns the `Allowed` and dies on a refusal, which there is a server defect. `cancelledRun(run, completedAt, envelope)` ends a run nobody finished, through `CancelQueuedRun` or `CancelRun`.

Changes to a run that do not move it have their own system actions: `HoldQueuedRun`, `UnholdQueuedRun`, `PositionQueuedRun`, `RecordDelegatedCompletion`, `AttachDelegatedTask`.

`screen` (in `src/forms/web/`) says which objects one screen shows and which actions it offers. The web app's screens are `apps/web/src/ontology/web.onto`, which imports the shared ontology as `T3` (`uses` in `onto.config.json` says which `.onto` file that is):

```sh
$O check apps/web/src/ontology/web.onto --uses T3=$F
$O compile --all     # writes web.onto.vibe (generated, ignored by git); onto.config.json names T3
```

Every event the server stores is also checked against the lifecycles (`apps/server/src/ontology/audit.vibe`, called from `EventStore.vibe`). A state change no lifecycle declares is logged as `ontology: undeclared move` with the declared choices. When you see that warning, the ontology is missing a move: add it, with a `when` that says why it happens.

## How to make a change

1. **Add a state.** Add it to the object's property type and to `states`, then add the move that reaches it. `onto check` tells you if nothing reaches it. Type-check: `Onto.Exact` fails until the contract has the same state, and every `match` on the state without a default fails until it handles the new one.
2. **Add an action.** Declare `action`, give it `by`, then add its move (or `stay`) to the lifecycle. Without it, `onto check` refuses the action and names the lifecycles it could join. Call `decide<Name>` where it is handled and `emit<Name>` where its event is built.
3. **Add a command.** Give the action `command "the.type"`. `decide<Object>Command` picks it up. The call stops compiling when the server accepts a command type no action declares.
4. **Change what an action sets.** Add the property to `sets` (and to the object, if the ontology did not name it yet). Until you do, the `emit<Name>` call that sets it does not compile.
5. **A rule needs a fact the ontology cannot compute.** Add `given name: Type` to the action and read `given.name` in the rule; the server computes the fact and passes it in the input (`{ ...command, name }`). Do not move the rule into the server, and do not import server or source-control helpers into the ontology.
6. **Add a refusal.** Add one `refuse Cause when … says …` line. Every `match` on that action's `cause` stops compiling until it handles the new cause.
7. **Add an object or a link.** Declare the object `backed by` its contract type with its `key` (several `key` lines make a composite key; a link cannot point at one). Declare the link with `via` naming the property that holds the other object's key. An object from another file comes in with `use`.
8. **Add a provider event.** Add its line to `translate ProviderEvent` (with `as`, `through` or `ignores`, so it says how it is stored) and to the `sends` of each provider that sends it. Until then `providers.onto` does not compile.
9. **Add a column or an event to a read model.** Add the `column` line (and a migration), or the `on` line of the `projection`.
10. **Add a control to a screen.** Add the action to the screen's `offers`. A user action no screen offers needs `omits Action "why"`.
11. Finish with `onto check --all`, `onto fmt --check --all`, the package's own `typecheck` and `test` scripts (they run under `onto run`, so reports name the `.onto` line and column), and `cd packages/onto && pnpm test`.

## Across files

- `use Name from "./x.onto"` in the source: another file's objects, for links.
- `uses` in `onto.config.json` (per file: import alias to `.onto` path): another file's objects, lifecycles and actions, for `translate … in Alias` and for `screen`. The source imports the lowered module under that alias. For one file: `onto check web.onto --uses T3=t3code.onto`.
- There is no `--with`. It was removed.

## Modeling rules

- A value with no identity is a property. A value that is another object's key is a link. A thing with its own key, facts and future references is an object.
- Split two object types when their lifecycles differ. Merge them when only the source format differs.
- State changes only through actions. Every action says who may run it; the lifecycle says when.
- Do not store what can be derived. Use `derive`.
- When a relationship has its own status, dates or owner, make it an object with a link to each end.
- When each state carries its own fields, use a `variant`. When there is exactly one, use `singleton`.
- Use the domain's own nouns. No `Item`, no `Record`, no `relates_to`.

## Don'ts

- Do not edit or commit `*.onto.vibe`, or the `.d.ts` and `.d.vibe.ts` files the declarations build writes. Check `jj diff --summary` before every commit.
- Do not hand-write a status guard for something the ontology declares. Call the decider.
- Do not write `type: "run.updated"` and a spread payload by hand. Call `emit<Name>`; if no action fits, declare one.
- Do not pass a whole object as `change`. Pass the properties the action sets.
- Do not silence an `ontology: undeclared move` warning. Declare the move.
- Do not add a `default` arm to a `match` on a lifecycle state or a refusal cause: it hides the next missing case.
- Do not weaken a compile error from `Onto.Property` or `Onto.Exact` with a cast. Fix the ontology or the contract so they agree.
- Do not hand-write a `Schema.Struct`, a column list or an event switch that a `wire`, `storage` or `projection` already declares.
- Do not write a scope beside an RPC method by hand. Declare `rpc` and `requires` on the action and read `rpcScopes`.
- Do not write `--with` or a `with` key. Import the other ontology's lowered module under an alias and name it under `uses`.
