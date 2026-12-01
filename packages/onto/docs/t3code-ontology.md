# The ontology of T3 Code

This is the T3 Code server written down as an ontology: what exists, how the things relate, what may change them, who may do it, and when. The source of truth is [`apps/server/src/ontology/t3code.onto`](../../../apps/server/src/ontology/t3code.onto). The tables in the second half of this file are generated from it with `onto doc`; do not edit them by hand.

In numbers: 14 object types, 18 link types, 5 lifecycles, 39 action types, 6 derived functions, 2 interfaces (shapes).

## Where each thing comes from in the code

`C` is `packages/contracts/src/orchestrationV2.ts`, `O` is `apps/server/src/orchestration-v2/Orchestrator.vibe`.

| Ontology object | The code's name | Declared at | Key |
| --- | --- | --- | --- |
| Project | `Project` | `packages/contracts/src/project.vibe:134` | `ProjectId` |
| Thread | `OrchestrationV2AppThread` | C:436 | `ThreadId` |
| Run | `OrchestrationV2Run` | C:666 | `RunId` |
| RunAttempt | `OrchestrationV2RunAttempt` | C:707 | `RunAttemptId` |
| ExecutionNode | `OrchestrationV2ExecutionNode` | C:732 | `NodeId` |
| Message | `OrchestrationV2ConversationMessage` | C:1259 | `MessageId` |
| TurnItem | `OrchestrationV2TurnItem` | C:1546 | `TurnItemId` |
| ProviderSession | `OrchestrationV2ProviderSession` | C:917 | `ProviderSessionId` |
| ProviderThread | `OrchestrationV2ProviderThread` | C:1045 | `ProviderThreadId` |
| ProviderTurn | `OrchestrationV2ProviderTurn` | C:1139 | `ProviderTurnId` |
| RuntimeRequest | `OrchestrationV2RuntimeRequest` | C:1176 | `RuntimeRequestId` |
| CheckpointScope | `OrchestrationV2CheckpointScope` | C:902 | `CheckpointScopeId` |
| Checkpoint | `OrchestrationV2Checkpoint` | C:1351 | `CheckpointId` |
| Subagent | `OrchestrationV2Subagent` | C:854 | `NodeId` |

All ids are branded strings made by `makeEntityId` in `packages/contracts/src/baseSchemas.vibe:229`.

Things the brief expected that the code does not have, and what stands in for them:

- **Turn.** There is no turn object. One user message answered by a provider is a **Run**. The provider's own turn is a **ProviderTurn**, and one try at a run is a **RunAttempt**.
- **Approval and Question.** Both are one object, **RuntimeRequest**, told apart by `kind` (`user_input` is a question; `command`, `file-read`, `file-change`, `mcp-elicitation` and `permission` are approvals).
- **Tool call.** A tool call is an **ExecutionNode** of kind `tool_call`, shown to the user as a **TurnItem**.
- **Attachment.** `ChatAttachment` is a value inside a message. It has no lifecycle and nothing links to it, so it is a property, not an object.
- **Workspace.** A workspace is `workspaceRoot` on Project and `worktreePath` on Thread: properties.
- **Queued run.** Not an object. It is a Run whose status is `queued`.
- **Provider** (Codex, Claude, OpenCode). A provider is configuration (`ProviderInstanceId`, `ProviderDriverKind`). What has a lifecycle is the running process, **ProviderSession**.

## Where each action is decided in the code

| Action | Command | Decided at |
| --- | --- | --- |
| RespondToRuntimeRequest | `runtime-request.respond` | `dispatchRuntimeRequestRespond`, O:8302 |
| DismissUserInput | `thread.user-input.dismiss` | `dispatchThreadUserInputDismiss`, O:8712 |
| DeliverRuntimeRequestResponse | (effect, after dispatch) | `RuntimeRequestService.vibe:77` |
| CancelRuntimeRequest, ExpireRuntimeRequest | (system) | `ProviderSessionManager.vibe:257`, `ProviderRuntimeRecoveryService.vibe:367`, `ThreadDeletion.vibe` |
| OpenRuntimeRequest | (provider event) | `ProviderEventIngestor.vibe:660` |
| CreateThread | `thread.create` | `dispatchThreadCreate`, O:2446 |
| ArchiveThread, UnarchiveThread, UpdateThread | `thread.archive`, `thread.unarchive`, the other `thread.*` mutations | `dispatchThreadMutation`, O:2751 |
| DeleteThread | `thread.delete` | `ThreadDeletion.vibe` (`planThreadDeletion`) |
| DispatchMessage | `message.dispatch` | `dispatchMessage`, O:4906 |
| StartQueuedRun, CancelQueuedRun, EditQueuedRun | `queued-run.start`, `.cancel`, `.edit` | O:9046, O:9148 |
| ReleasePreparedRun, FailPreparedRun, RetryPreparedRun, ReportPreparedRunProgress | `prepared-run.*` | O:9304 to O:9530 |
| InterruptRun | `run.interrupt` | `dispatchRunInterrupt`, O:10496 |
| RollBackToCheckpoint, RollBackRun | `checkpoint.rollback` | O:11158, `CheckpointRollbackService.vibe:330` |
| BeginRun, AwaitRun, ResumeRun, CompleteRun, FailRun | (provider events) | `RunExecutionService.vibe`, `RunFinalizationService.vibe`, `ProviderEventIngestor.vibe` |
| ReleaseProviderSession | `provider-session.detach` | `dispatchProviderSessionDetach`, O:3876, `ProviderSessionManager.vibe:251` |

Who may run an action follows the one split the code makes: commands in `OrchestrationV2Command` (C:2866) come from a client and are `by user`; commands in `OrchestrationV2InternalCommand` (C:3337) and writes made by services are `by system`; writes that follow a provider event are `by provider`.

## Modeling decisions

These follow the decision rules of the Palantir-style ontology skill (`rudironsoni/ontology-brain`) and Palantir's own definitions.

- **Property, link or object.** A value with no identity of its own is a property (`title`, `archivedAt`, `responseCapability`). A value that is another object's key is a link (`threadId`, `runId`, `scopeId`). A thing with its own key, facts and future references is an object.
- **One object type per lifecycle.** Run, RunAttempt and ProviderTurn look alike but move through different states for different reasons, so they are three object types. Approvals and questions move through the same four states, so they are one.
- **Actions are the only way state changes.** Every transition in a lifecycle names the action that causes it. An action no lifecycle uses is an error, and so is a state nothing reaches.
- **Each action says who and when.** `by` names the actors. The lifecycle gives the states the action is valid in. `refuse` lines are the submission criteria, each with its failure message.
- **Derived, not stored.** A thread's `presence` (active, archived, deleted) is derived from `archivedAt` and `deletedAt`. `isBlocking` on Run and `isAnswerable` on RuntimeRequest are functions. None is stored twice.
- **The ontology is backed by the contracts.** Every object is `backed by` its type in `@t3tools/contracts`, the way a Palantir object type is backed by a dataset. A property or state that drifts from the contract fails to compile.

## Anti-patterns avoided

- **Duplicate facts.** The thread's shell status (`OrchestrationV2ShellThreadStatus`, C:2008) repeats the latest run's status. The ontology does not give Thread a `status`; it is read through the `RunThread` link.
- **Source-shaped modeling.** `OrchestrationV2ThreadProjection` and `OrchestrationV2ThreadShell` are read models shaped for the wire. They are not object types.
- **Generic object types.** The code calls a step an "execution node" and the ontology keeps that name. There is no `Item` or `Record` type.
- **Premature taxonomy.** No object type was added for a noun the code does not have (Turn, Approval, Question, Workspace, ToolCall).
- **Overloaded relationships.** There is no `relates_to`. A thread reaches its provider's side through `ProviderThreadThread` and its delegated work through `SubagentThread` and `SubagentChildThread`, each with a reading in both directions.
- **Manual counts.** `itemCount` and `pendingBackgroundTasks` on the shell are counts over links. They are not properties here.
- **Link metadata in the link.** A delegated task has a status, a prompt and a result, so the relationship between a parent thread and its child is promoted to an object, Subagent, with a link to each end.

## Not modeled yet

- Thread settling, snoozing and pinning (`thread.settle`, `.snooze`, `.pin` and their reverses) share `UpdateThread`. They are a second, independent state of a thread and want their own lifecycle.
- Guest shares, pull-request links, plans, context handoffs and transfers, scheduled tasks.
- The Subagent, RunAttempt, ProviderTurn and ExecutionNode lifecycles (their states are in the contracts; their transitions are not declared here).
- The provider-driven run transitions (`BeginRun` to `FailRun`) and every provider session transition are declared from reading the services. The server does not call their deciders yet.
- Many-to-many links. onto links hold one key (`via`), which fits every relationship above.

## Object types

| Object | Key | Backed by | Properties | Shapes |
| --- | --- | --- | --- | --- |
| Project | `id` | ProjectContract | title, workspaceRoot |  |
| Thread | `id` | OrchestrationV2AppThread | projectId, providerInstanceId, activeProviderThreadId, title, archivedAt, deletedAt, settledOverride |  |
| Run | `id` | OrchestrationV2Run | threadId, userMessageId, activeAttemptId, checkpointId, ordinal, status, startedAt, completedAt | Started, InThread |
| RunAttempt | `id` | OrchestrationV2RunAttempt | runId, providerThreadId, reason, startedAt, completedAt | Started |
| ExecutionNode | `id` | OrchestrationV2ExecutionNode | threadId, runId, parentNodeId, runtimeRequestId, startedAt, completedAt | Started, InThread |
| Message | `id` | OrchestrationV2ConversationMessage | threadId, runId, role, text | InThread |
| TurnItem | `id` | OrchestrationV2TurnItem | threadId, runId, nodeId | InThread |
| ProviderSession | `id` | OrchestrationV2ProviderSession | providerInstanceId, status, lastError |  |
| ProviderThread | `id` | OrchestrationV2ProviderThread | providerSessionId, appThreadId |  |
| ProviderTurn | `id` | OrchestrationV2ProviderTurn | providerThreadId, nodeId, runAttemptId, status, startedAt, completedAt | Started |
| RuntimeRequest | `id` | OrchestrationV2RuntimeRequest | nodeId, providerTurnId, kind, status, resolvedAt, decision?, feedback? |  |
| CheckpointScope | `id` | OrchestrationV2CheckpointScope | threadId, runId | InThread |
| Checkpoint | `id` | OrchestrationV2Checkpoint | threadId, scopeId, runId, status | InThread |
| Subagent | `id` | OrchestrationV2Subagent | threadId, childThreadId, status | InThread |

## Link types

| Link | Forward | Reverse | Stored in |
| --- | --- | --- | --- |
| ThreadProject | many Thread belongs to one Project | one Project holds many Thread | Thread.projectId |
| RunThread | many Run runs in one Thread | one Thread has many Run | Run.threadId |
| RunMessage | one Run answers one Message | one Message starts one Run | Run.userMessageId |
| AttemptRun | many RunAttempt tries one Run | one Run is tried by many RunAttempt | RunAttempt.runId |
| NodeRun | many ExecutionNode is a step of one Run | one Run is made of many ExecutionNode | ExecutionNode.runId |
| NodeParent | many ExecutionNode is under one ExecutionNode | one ExecutionNode contains many ExecutionNode | ExecutionNode.parentNodeId |
| MessageThread | many Message is said in one Thread | one Thread contains many Message | Message.threadId |
| TurnItemRun | many TurnItem is shown in one Run | one Run shows many TurnItem | TurnItem.runId |
| ProviderThreadSession | many ProviderThread is loaded in one ProviderSession | one ProviderSession loads many ProviderThread | ProviderThread.providerSessionId |
| ProviderThreadThread | many ProviderThread is the provider's side of one Thread | one Thread is carried by many ProviderThread | ProviderThread.appThreadId |
| ProviderTurnThread | many ProviderTurn happens on one ProviderThread | one ProviderThread has many ProviderTurn | ProviderTurn.providerThreadId |
| ProviderTurnAttempt | many ProviderTurn carries out one RunAttempt | one RunAttempt is carried out by many ProviderTurn | ProviderTurn.runAttemptId |
| RequestNode | one RuntimeRequest blocks one ExecutionNode | one ExecutionNode waits on one RuntimeRequest | RuntimeRequest.nodeId |
| RequestTurn | many RuntimeRequest was asked during one ProviderTurn | one ProviderTurn asked many RuntimeRequest | RuntimeRequest.providerTurnId |
| CheckpointScopeOf | many Checkpoint is captured in one CheckpointScope | one CheckpointScope captures many Checkpoint | Checkpoint.scopeId |
| CheckpointRun | many Checkpoint saves the files after one Run | one Run is saved by many Checkpoint | Checkpoint.runId |
| SubagentThread | many Subagent was delegated by one Thread | one Thread delegates to many Subagent | Subagent.threadId |
| SubagentChildThread | one Subagent works in one Thread | one Thread is the work of one Subagent | Subagent.childThreadId |

## Lifecycles

### RuntimeRequestStatus (RuntimeRequest.status)

States: pending, resolved, expired, cancelled. Initial: pending. Terminal: resolved, expired, cancelled.

| From | To | Action | When |
| --- | --- | --- | --- |
| new | pending | OpenRuntimeRequest |  |
| pending | resolved | RespondToRuntimeRequest | the user answers or decides |
| pending | resolved | DismissUserInput | the user dismisses a question the provider let go of |
| pending | cancelled | CancelRuntimeRequest |  |
| pending | expired | ExpireRuntimeRequest |  |
| resolved | resolved | DeliverRuntimeRequestResponse |  |

### ThreadPresence (Thread.presence)

States: active, archived, deleted. Initial: active. Terminal: deleted.

| From | To | Action | When |
| --- | --- | --- | --- |
| new | active | CreateThread |  |
| active | archived | ArchiveThread |  |
| archived | active | UnarchiveThread |  |
| active | deleted | DeleteThread | the thread was live |
| archived | deleted | DeleteThread | the thread was archived |
| active | active | UpdateThread |  |
| archived | archived | UpdateThread |  |

### RunStatus (Run.status)

States: preparing, queued, starting, running, waiting, completed, interrupted, failed, cancelled, rolled_back. Initial: preparing, queued. Terminal: interrupted, cancelled, rolled_back.

| From | To | Action | When |
| --- | --- | --- | --- |
| new | queued | DispatchMessage | the message can start or wait its turn |
| new | preparing | DispatchMessage | the workspace must be prepared first |
| queued | starting | StartQueuedRun | the user sends it now |
| queued | starting | ReleaseQueuedRun | the run ahead of it finished |
| queued | cancelled | CancelQueuedRun |  |
| queued | queued | EditQueuedRun |  |
| preparing | preparing | ReportPreparedRunProgress |  |
| preparing | starting | ReleasePreparedRun |  |
| preparing | failed | FailPreparedRun |  |
| failed | preparing | RetryPreparedRun |  |
| starting | running | BeginRun |  |
| running | waiting | AwaitRun |  |
| waiting | running | ResumeRun |  |
| running | completed | CompleteRun | the provider finished |
| waiting | completed | CompleteRun | the provider finished while waiting |
| starting | failed | FailRun | the provider never started |
| running | failed | FailRun | the provider failed |
| preparing | interrupted | InterruptRun | stopped while preparing |
| starting | interrupted | InterruptRun | stopped while starting |
| running | interrupted | InterruptRun | stopped while running |
| waiting | interrupted | InterruptRun | stopped while waiting |
| completed | rolled_back | RollBackRun |  |

### ProviderSessionStatus (ProviderSession.status)

States: starting, ready, running, waiting, stopped, error. Initial: starting. Terminal: none.

| From | To | Action | When |
| --- | --- | --- | --- |
| new | starting | AttachProviderSession |  |
| starting | ready | ReadyProviderSession |  |
| ready | running | BeginProviderWork |  |
| running | waiting | PauseProviderWork |  |
| waiting | running | ContinueProviderWork |  |
| running | ready | FinishProviderWork | the turn ended |
| waiting | ready | FinishProviderWork | the turn ended while waiting |
| starting | stopped | ReleaseProviderSession | released before it was ready |
| ready | stopped | ReleaseProviderSession | idle timeout or shutdown |
| running | stopped | ReleaseProviderSession | shutdown during a turn |
| waiting | stopped | ReleaseProviderSession | shutdown while waiting |
| starting | error | FailProviderSession | it never started |
| ready | error | FailProviderSession | runtime error while idle |
| running | error | FailProviderSession | runtime error during a turn |
| waiting | error | FailProviderSession | runtime error while waiting |
| stopped | starting | RestartProviderSession | the thread is used again |
| error | starting | RestartProviderSession | recovery |

### CheckpointStatus (Checkpoint.status)

States: ready, missing, error, stale. Initial: ready, missing, error. Terminal: stale.

| From | To | Action | When |
| --- | --- | --- | --- |
| new | ready | CaptureCheckpoint |  |
| ready | ready | RollBackToCheckpoint |  |
| ready | stale | SupersedeCheckpoint |  |

## Action types

| Action | On | Who | Command | Valid in | Refused with | Sets | Emits |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OpenRuntimeRequest | RuntimeRequest | provider |  | new |  |  | runtime-request.updated |
| RespondToRuntimeRequest | RuntimeRequest | user | `runtime-request.respond` | pending | NotResumable, FeedbackNotAllowed | status, resolvedAt, decision, feedback | runtime-request.updated, node.updated, turn-item.updated |
| DismissUserInput | RuntimeRequest | user | `thread.user-input.dismiss` | pending | NeedsAnswer | status, resolvedAt, decision | runtime-request.updated |
| CancelRuntimeRequest | RuntimeRequest | system |  | pending |  | status | runtime-request.updated |
| ExpireRuntimeRequest | RuntimeRequest | system |  | pending |  | status | runtime-request.updated |
| DeliverRuntimeRequestResponse | RuntimeRequest | system |  | resolved | NotResumable |  |  |
| CreateThread | Thread | user, provider, system | `thread.create` | new |  |  | thread.created |
| ArchiveThread | Thread | user | `thread.archive` | active |  | archivedAt | thread.archived |
| UnarchiveThread | Thread | user | `thread.unarchive` | archived |  | archivedAt | thread.unarchived |
| DeleteThread | Thread | user | `thread.delete` | active, archived |  | deletedAt | thread.deleted |
| UpdateThread | Thread | user, system |  | active, archived |  | title, settledOverride | thread.metadata-updated |
| DispatchMessage | Run | user, system | `message.dispatch` | new |  |  | message.updated, run.created |
| StartQueuedRun | Run | user | `queued-run.start` | queued |  | status | run.updated |
| ReleaseQueuedRun | Run | system |  | queued |  | status | run.updated |
| CancelQueuedRun | Run | user | `queued-run.cancel` | queued |  | status, completedAt | run.updated |
| EditQueuedRun | Run | user | `queued-run.edit` | queued |  |  | message.updated, turn-item.updated |
| ReportPreparedRunProgress | Run | system | `prepared-run.progress` | preparing |  |  | turn-item.updated |
| ReleasePreparedRun | Run | system | `prepared-run.release` | preparing |  | status | run.updated |
| FailPreparedRun | Run | system | `prepared-run.fail` | preparing |  | status, completedAt | run.updated |
| RetryPreparedRun | Run | user | `prepared-run.retry` | failed |  | status | run.updated |
| BeginRun | Run | provider |  | starting |  | status, startedAt | run.updated |
| AwaitRun | Run | provider |  | running |  | status | run.updated |
| ResumeRun | Run | provider |  | waiting |  | status | run.updated |
| CompleteRun | Run | provider |  | running, waiting |  | status, completedAt, checkpointId | run.updated |
| FailRun | Run | provider, system |  | starting, running |  | status, completedAt | run.updated |
| InterruptRun | Run | user, system | `run.interrupt` | preparing, starting, running, waiting |  | status, completedAt | run.updated |
| RollBackRun | Run | system |  | completed |  | status | run.updated |
| AttachProviderSession | ProviderSession | system |  | new |  |  | provider-session.attached |
| ReadyProviderSession | ProviderSession | provider |  | starting |  | status | provider-session.updated |
| BeginProviderWork | ProviderSession | provider |  | ready |  | status | provider-session.updated |
| PauseProviderWork | ProviderSession | provider |  | running |  | status | provider-session.updated |
| ContinueProviderWork | ProviderSession | provider |  | waiting |  | status | provider-session.updated |
| FinishProviderWork | ProviderSession | provider |  | running, waiting |  | status | provider-session.updated |
| ReleaseProviderSession | ProviderSession | user, system | `provider-session.detach` | starting, ready, running, waiting |  | status | provider-session.detached |
| FailProviderSession | ProviderSession | provider, system |  | starting, ready, running, waiting |  | status, lastError | provider-session.updated |
| RestartProviderSession | ProviderSession | system |  | stopped, error |  | status, lastError | provider-session.updated |
| CaptureCheckpoint | Checkpoint | system |  | new |  |  | checkpoint.captured |
| RollBackToCheckpoint | Checkpoint | user | `checkpoint.rollback` | ready |  |  | thread.metadata-updated, checkpoint.rollback-requested |
| SupersedeCheckpoint | Checkpoint | system |  | ready |  | status | checkpoint.captured |

## Functions (derived values)

| Name | On | Type | Definition |
| --- | --- | --- | --- |
| isAnswerable | RuntimeRequest | `boolean` | `it.status === "pending" && it.responseCapability.type !== "not_resumable"` |
| answerRoute | RuntimeRequest | `"provider" \| "message" \| "none"` | `it.responseCapability.type === "live" ? "provider" : it.responseCapability.type === "message" ? "message" : "none"` |
| presence | Thread | `"active" \| "archived" \| "deleted"` | `it.deletedAt !== null ? "deleted" : it.archivedAt !== null ? "archived" : "active"` |
| isBlocking | Run | `boolean` | `it.status === "preparing" \|\| it.status === "starting" \|\| it.status === "running" \|\| it.status === "waiting"` |
| isQueued | Run | `boolean` | `it.status === "queued"` |
| isLive | ProviderSession | `boolean` | `it.status !== "stopped" && it.status !== "error"` |

## Interfaces (shapes)

| Shape | Properties | Implemented by |
| --- | --- | --- |
| Started | startedAt: DateTime.Utc \| null, completedAt: DateTime.Utc \| null | Run, RunAttempt, ExecutionNode, ProviderTurn |
| InThread | threadId: ThreadId | Run, ExecutionNode, Message, TurnItem, CheckpointScope, Checkpoint, Subagent |
