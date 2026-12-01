# The ontology of T3 Code

This is the T3 Code server written down as an ontology: what exists, how the things relate, what may change them, who may do it, and when. The source of truth is [`packages/contracts/src/ontology/t3code.onto`](../../contracts/src/ontology/t3code.onto), the shared core; twenty more `.onto` files across the apps build on it (the explainer lists them). The tables in the second half of this file are generated from it with `onto doc`; do not edit them by hand.

In numbers: 14 object types, 18 link types, 7 lifecycles, 108 action types (67 of them are the 67 commands the orchestrator dispatches), 41 event types, 6 derived functions, 2 interfaces (shapes).

## Where each thing comes from in the code

`C` is `packages/contracts/src/orchestrationV2.ts`, `O` is `apps/server/src/orchestration-v2/Orchestrator.vibe`.

| Ontology object | The code's name                      | Declared at                               | Key                 |
| --------------- | ------------------------------------ | ----------------------------------------- | ------------------- |
| Project         | `Project`                            | `packages/contracts/src/project.vibe:134` | `ProjectId`         |
| Thread          | `OrchestrationV2AppThread`           | C:436                                     | `ThreadId`          |
| Run             | `OrchestrationV2Run`                 | C:666                                     | `RunId`             |
| RunAttempt      | `OrchestrationV2RunAttempt`          | C:707                                     | `RunAttemptId`      |
| ExecutionNode   | `OrchestrationV2ExecutionNode`       | C:732                                     | `NodeId`            |
| Message         | `OrchestrationV2ConversationMessage` | C:1259                                    | `MessageId`         |
| TurnItem        | `OrchestrationV2TurnItem`            | C:1546                                    | `TurnItemId`        |
| ProviderSession | `OrchestrationV2ProviderSession`     | C:917                                     | `ProviderSessionId` |
| ProviderThread  | `OrchestrationV2ProviderThread`      | C:1045                                    | `ProviderThreadId`  |
| ProviderTurn    | `OrchestrationV2ProviderTurn`        | C:1139                                    | `ProviderTurnId`    |
| RuntimeRequest  | `OrchestrationV2RuntimeRequest`      | C:1176                                    | `RuntimeRequestId`  |
| CheckpointScope | `OrchestrationV2CheckpointScope`     | C:902                                     | `CheckpointScopeId` |
| Checkpoint      | `OrchestrationV2Checkpoint`          | C:1351                                    | `CheckpointId`      |
| Subagent        | `OrchestrationV2Subagent`            | C:854                                     | `NodeId`            |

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

| Action                                                                                                                                           | Command                                                          | Decided at                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| RespondToRuntimeRequest                                                                                                                          | `runtime-request.respond`                                        | `dispatchRuntimeRequestRespond`, O:8302                                                             |
| DismissUserInput                                                                                                                                 | `thread.user-input.dismiss`                                      | `dispatchThreadUserInputDismiss`, O:8712                                                            |
| DeliverRuntimeRequestResponse                                                                                                                    | (effect, after dispatch)                                         | `RuntimeRequestService.vibe:77`                                                                     |
| CancelRuntimeRequest, ExpireRuntimeRequest                                                                                                       | (system)                                                         | `ProviderSessionManager.vibe:257`, `ProviderRuntimeRecoveryService.vibe:367`, `ThreadDeletion.vibe` |
| OpenRuntimeRequest                                                                                                                               | (provider event)                                                 | `ProviderEventIngestor.vibe:660`                                                                    |
| CreateThread                                                                                                                                     | `thread.create`                                                  | `dispatchThreadCreate`, O:2446                                                                      |
| ArchiveThread, UnarchiveThread and the 27 other thread mutations (settle, snooze, pin, reorder, metadata, pull requests, modes, provider switch) | `thread.archive`, …                                              | `dispatchThreadMutation`, one call to `Ontology.decideThreadCommand`                                |
| VisitThread, the five guest share actions                                                                                                        | `thread.visit`, `thread.guest-share.*`, `thread.guest-message.*` | `dispatchThreadVisit`, `dispatchGuestShare`                                                         |
| DeleteThread                                                                                                                                     | `thread.delete`                                                  | `ThreadDeletion.vibe` (`planThreadDeletion`)                                                        |
| DispatchMessage                                                                                                                                  | `message.dispatch`                                               | `dispatchMessage`, O:4906                                                                           |
| StartQueuedRun, CancelQueuedRun, EditQueuedRun                                                                                                   | `queued-run.start`, `.cancel`, `.edit`                           | O:9046, O:9148                                                                                      |
| ReleasePreparedRun, FailPreparedRun, RetryPreparedRun, ReportPreparedRunProgress                                                                 | `prepared-run.*`                                                 | O:9304 to O:9530                                                                                    |
| InterruptRun                                                                                                                                     | `run.interrupt`                                                  | `dispatchRunInterrupt`, O:10496                                                                     |
| RollBackToCheckpoint, RollBackRun                                                                                                                | `checkpoint.rollback`                                            | O:11158, `CheckpointRollbackService.vibe:330`                                                       |
| BeginRun, AwaitRun, ResumeRun, CompleteRun, FailRun                                                                                              | (provider events)                                                | `RunExecutionService.vibe`, `RunFinalizationService.vibe`, `ProviderEventIngestor.vibe`             |
| ReleaseProviderSession                                                                                                                           | `provider-session.detach`                                        | `dispatchProviderSessionDetach`, O:3876, `ProviderSessionManager.vibe:251`                          |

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

## How the lifecycles were checked

The first lifecycles were written from reading the services. Then `apps/server/src/ontology/audit.vibe` was added to the event store: every stored run, provider session, runtime request, checkpoint, thread and subagent event is compared with its lifecycle, and a change no lifecycle declares is logged as `ontology: undeclared move`. Running the server's test suite with that check on found 31 undeclared moves (`evidence/moves.txt`). Each is now declared with the action that makes it and a `when` that says why. Line numbers in the two tables above are from the first version of this branch; function names are the stable reference.

## Wired and not wired

- **Decided by the ontology (a decider is called), 41 of 67 commands:** every thread mutation, visit and guest share command; `runtime-request.respond`; `thread.user-input.dismiss`; delivering a request's answer; `queued-run.cancel`, `.edit`, `.start`, `.reorder`; `queued-message.promote-to-steer`; `prepared-run.release`, `.fail`, `.retry`; `run.interrupt` before the provider started; releasing live provider sessions at shutdown and startup.
- **Event built by the ontology (`emit<Action>`):** the thread mutations; every `run.updated` in `Orchestrator.vibe` (queue hold and release, position, cancel, fail, restart, release, interrupt, delegated completion, delegated task); the run events of `ThreadDeletion.vibe` and `ProviderRuntimeRecoveryService.vibe`; `ReleaseProviderSession`. Outside a command the server uses `declared()` and `cancelledRun()` from `apps/server/src/ontology/decided.vibe`.
- **Checked at the event store, not decided:** the moves a provider reports, and six `run.updated` events still written by hand in `CheckpointCaptureService`, `CheckpointRollbackService`, `ProviderEventIngestor`, `ProviderTurnStartService` (two) and `RunExecutionService`. Their target state is computed, or they roll back a run from a state the lifecycle does not list.
- **Declared only, 26 commands:** the commands whose guards mix several objects (`thread.fork`, `thread.merge_back`, the `delegated_task.*` family, `queue.resume`, `thread.stop`, `subagent.stop`, the internal record commands). Their valid states are in the ontology; the server still guards them by hand.

## Not modeled yet

- Thread settling, snoozing and pinning are declared as actions, but "settled", "snoozed" and "pinned" are not a lifecycle of their own yet. They are a second, independent state of a thread.
- Plans, context handoffs and transfers, scheduled tasks.
- The RunAttempt, ProviderTurn and ExecutionNode lifecycles (their states are in the contracts; their transitions are not declared here).
- Many-to-many links. onto links hold one key (`via`), which fits every relationship above.

## Object types

| Object | Key | Backed by | Properties | Shapes |
| --- | --- | --- | --- | --- |
| Project | `id` | ProjectContract | title, workspaceRoot |  |
| Thread | `id` | OrchestrationV2AppThread | projectId, providerInstanceId, activeProviderThreadId, title, archivedAt, deletedAt, updatedAt, lastVisitedAt, settledOverride, settledAt, unsettledAt?, snoozedUntil?, snoozedAt?, lastSnoozeWakeAt?, pinnedAt?, pinOrderKey?, activeOrderKey?, autoSettleDisabledAt? |  |
| Run | `id` | OrchestrationV2Run | threadId, providerInstanceId, modelSelection, providerThreadId, userMessageId, rootNodeId, activeAttemptId, contextHandoffId, delegatedTaskId?, workStartedAt?, delegatedCompletion?, checkpointId, ordinal, queuePosition?, queueHeld?, status, startedAt, completedAt | Started, InThread |
| RunAttempt | `id` | OrchestrationV2RunAttempt | runId, providerThreadId, reason, startedAt, completedAt | Started |
| ExecutionNode | `id` | OrchestrationV2ExecutionNode | threadId, runId, parentNodeId, runtimeRequestId, startedAt, completedAt | Started, InThread |
| Message | `id` | OrchestrationV2ConversationMessage | threadId, runId, role, text | InThread |
| TurnItem | `id` | OrchestrationV2TurnItem | threadId, runId, nodeId | InThread |
| ProviderSession | `id` | OrchestrationV2ProviderSession | providerInstanceId, status, lastError, updatedAt |  |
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
| ProviderThreadThread | many ProviderThread backs one Thread | one Thread is carried by many ProviderThread | ProviderThread.appThreadId |
| ProviderTurnThread | many ProviderTurn happens on one ProviderThread | one ProviderThread has many ProviderTurn | ProviderTurn.providerThreadId |
| ProviderTurnAttempt | many ProviderTurn carries out one RunAttempt | one RunAttempt is carried out by many ProviderTurn | ProviderTurn.runAttemptId |
| RequestNode | one RuntimeRequest blocks one ExecutionNode | one ExecutionNode waits on one RuntimeRequest | RuntimeRequest.nodeId |
| RequestTurn | many RuntimeRequest was asked during one ProviderTurn | one ProviderTurn asked many RuntimeRequest | RuntimeRequest.providerTurnId |
| CheckpointScopeOf | many Checkpoint is captured in one CheckpointScope | one CheckpointScope captures many Checkpoint | Checkpoint.scopeId |
| CheckpointRun | many Checkpoint saves files after one Run | one Run is saved by many Checkpoint | Checkpoint.runId |
| SubagentThread | many Subagent was delegated by one Thread | one Thread delegates to many Subagent | Subagent.threadId |
| SubagentChildThread | one Subagent works in one Thread | one Thread is the work of one Subagent | Subagent.childThreadId |

## Lifecycles

### RuntimeRequestStatus (RuntimeRequest.status)

States: pending, resolved, expired, cancelled. Initial: pending. Terminal: expired, cancelled.

| From | To | Action | When |
| --- | --- | --- | --- |
| new | pending | OpenRuntimeRequest |  |
| pending | resolved | RespondToRuntimeRequest | the user answers or decides |
| pending | resolved | DismissUserInput | the user dismisses a question the provider let go of |
| pending | cancelled | CancelRuntimeRequest |  |
| pending | expired | ExpireRuntimeRequest |  |
| resolved | resolved | DeliverRuntimeRequestResponse |  |
| resolved | pending | ReopenRuntimeRequest |  |
| pending | pending | FailRuntimeRequestDelivery |  |
| resolved | resolved | FailRuntimeRequestDelivery |  |
| expired | expired | FailRuntimeRequestDelivery |  |
| cancelled | cancelled | FailRuntimeRequestDelivery |  |

### ThreadPresence (Thread.presence)

States: active, archived, deleted. Initial: active. Terminal: deleted.

| From | To | Action | When |
| --- | --- | --- | --- |
| new | active | CreateThread |  |
| active | archived | ArchiveThread |  |
| archived | active | UnarchiveThread |  |
| active | deleted | DeleteThread | the thread was live |
| archived | deleted | DeleteThread | the thread was archived |
| active | active | SettleThread |  |
| active | active | UnsettleThread |  |
| active | active | SnoozeThread |  |
| active | active | UnsnoozeThread |  |
| active | active | SetThreadAutoSettle |  |
| active | active | PinThread |  |
| active | active | UnpinThread |  |
| active | active | ReorderPinnedThread |  |
| active | active | ReorderActiveThread |  |
| active | active | SyncThreadPullRequest |  |
| active | active | VisitThread |  |
| archived | archived | VisitThread |  |
| active | active | MarkThreadUnread |  |
| archived | archived | MarkThreadUnread |  |
| active | active | UpdateThreadMetadata |  |
| archived | archived | UpdateThreadMetadata |  |
| active | active | CompleteThreadTitleRegeneration |  |
| archived | archived | CompleteThreadTitleRegeneration |  |
| active | active | LinkThreadPullRequest |  |
| archived | archived | LinkThreadPullRequest |  |
| active | active | UnlinkThreadPullRequest |  |
| archived | archived | UnlinkThreadPullRequest |  |
| active | active | SyncThreadPullRequestLink |  |
| archived | archived | SyncThreadPullRequestLink |  |
| active | active | WatchThreadPullRequest |  |
| archived | archived | WatchThreadPullRequest |  |
| active | active | SyncThreadPullRequestWatch |  |
| archived | archived | SyncThreadPullRequestWatch |  |
| active | active | SetThreadRuntimeMode |  |
| archived | archived | SetThreadRuntimeMode |  |
| active | active | SetThreadInteractionMode |  |
| archived | archived | SetThreadInteractionMode |  |
| active | active | SetThreadModelSelection |  |
| archived | archived | SetThreadModelSelection |  |
| active | active | SwitchThreadProvider |  |
| archived | archived | SwitchThreadProvider |  |
| active | active | OpenGuestShare |  |
| archived | archived | OpenGuestShare |  |
| active | active | RedeemGuestShare |  |
| archived | archived | RedeemGuestShare |  |
| active | active | CloseGuestShare |  |
| archived | archived | CloseGuestShare |  |
| active | active | SubmitGuestMessage |  |
| archived | archived | SubmitGuestMessage |  |
| active | active | DismissGuestMessage |  |
| archived | archived | DismissGuestMessage |  |
| active | active | AutoSettleThread |  |
| active | active | ResumeQueue |  |
| active | active | StopThread |  |
| archived | archived | StopThread |  |
| active | active | FailCheckpointRollback |  |
| archived | archived | FailCheckpointRollback |  |
| active | active | ForkThread |  |
| archived | archived | ForkThread |  |
| deleted | deleted | ForkThread |  |
| active | active | MergeBackThread |  |
| archived | archived | MergeBackThread |  |
| deleted | deleted | MergeBackThread |  |
| active | active | RecordCreatedThread |  |
| archived | archived | RecordCreatedThread |  |
| deleted | deleted | RecordCreatedThread |  |
| active | active | SettleBackgroundWork |  |
| archived | archived | SettleBackgroundWork |  |
| deleted | deleted | SettleBackgroundWork |  |

### RunStatus (Run.status)

States: preparing, queued, starting, running, waiting, completed, interrupted, failed, cancelled, rolled_back. Initial: preparing, queued, starting. Terminal: rolled_back.

| From | To | Action | When |
| --- | --- | --- | --- |
| new | starting | DispatchMessage | the thread is free, so it starts at once |
| new | queued | DispatchMessage | another run is in progress, so it waits its turn |
| new | preparing | DispatchMessage | the workspace must be prepared first |
| new | running | AdoptRun | the provider was already working on it |
| new | waiting | AdoptRun | the provider was already waiting on it |
| new | completed | AdoptRun | history is imported, or the turn already ended |
| new | failed | AdoptRun | the turn already failed |
| new | interrupted | AdoptRun | the turn was already stopped |
| new | cancelled | AdoptRun | the turn was already cancelled |
| new | rolled_back | AdoptRun | imported history was already rolled back |
| queued | starting | ReleaseQueuedRun |  |
| queued | cancelled | CancelQueuedRun | the user removes it from the queue |
| queued | cancelled | PromoteQueuedRunToSteer | its message is steered into the running run |
| preparing | starting | ReleasePreparedRun |  |
| preparing | failed | FailPreparedRun |  |
| failed | preparing | RetryPreparedRun |  |
| starting | running | BeginRun |  |
| running | waiting | AwaitRun | the provider's turn ended and the run waits for its checkpoint or an answer |
| starting | waiting | AwaitRun | it asks before the provider reports a start |
| waiting | running | ResumeRun |  |
| running | completed | CompleteRun | the provider finished |
| waiting | completed | CompleteRun | the provider finished while waiting |
| starting | completed | CompleteRun | the provider finished before it reported a start |
| preparing | completed | CompleteRun | it ended while the workspace was being prepared |
| starting | failed | FailRun | the provider never started |
| running | failed | FailRun | the provider failed |
| queued | failed | FailRun | it could not be started from the queue |
| interrupted | failed | FailRun | the provider reports a failure after the stop |
| cancelled | failed | FailRun | the provider reports a failure after the cancel |
| preparing | interrupted | InterruptRun | stopped while preparing |
| starting | interrupted | InterruptRun | stopped while starting |
| running | interrupted | InterruptRun | stopped while running |
| waiting | interrupted | InterruptRun | stopped while waiting |
| completed | interrupted | InterruptRun | stopped while its background work ran |
| preparing | cancelled | CancelRun | the server shut down while it prepared |
| starting | cancelled | CancelRun | the server shut down or lost the provider before it started |
| running | cancelled | CancelRun | the server shut down or lost the provider while it ran |
| waiting | cancelled | CancelRun | the server shut down or lost the provider while it waited |
| running | starting | RestartRun |  |
| completed | starting | ReopenRun | the provider is asked to continue it |
| completed | running | ReopenRun | the provider kept working after it reported the end |
| completed | waiting | ReopenRun | the provider asks something after it reported the end |
| failed | running | ReopenRun | the provider recovered |
| completed | rolled_back | RollBackRun | the thread goes back to before a finished run |
| interrupted | rolled_back | RollBackRun | the thread goes back to before a stopped run |
| failed | rolled_back | RollBackRun | the thread goes back to before a failed run |
| cancelled | rolled_back | RollBackRun | the thread goes back to before a cancelled run |
| queued | queued | StartQueuedRun |  |
| queued | queued | PromoteQueuedRunToSteer |  |
| queued | queued | EditQueuedRun |  |
| queued | queued | ReorderQueuedRun |  |
| preparing | preparing | RequestDelegatedTask |  |
| starting | starting | RequestDelegatedTask |  |
| running | running | RequestDelegatedTask |  |
| waiting | waiting | RequestDelegatedTask |  |
| preparing | preparing | RequestRemoteDelegatedTask |  |
| starting | starting | RequestRemoteDelegatedTask |  |
| running | running | RequestRemoteDelegatedTask |  |
| waiting | waiting | RequestRemoteDelegatedTask |  |
| preparing | preparing | AcceptNotificationDelivery |  |
| queued | queued | AcceptNotificationDelivery |  |
| starting | starting | AcceptNotificationDelivery |  |
| running | running | AcceptNotificationDelivery |  |
| waiting | waiting | AcceptNotificationDelivery |  |
| completed | completed | AcceptNotificationDelivery |  |
| interrupted | interrupted | AcceptNotificationDelivery |  |
| failed | failed | AcceptNotificationDelivery |  |
| cancelled | cancelled | AcceptNotificationDelivery |  |
| rolled_back | rolled_back | AcceptNotificationDelivery |  |
| preparing | preparing | RecordSecretRequest |  |
| queued | queued | RecordSecretRequest |  |
| starting | starting | RecordSecretRequest |  |
| running | running | RecordSecretRequest |  |
| waiting | waiting | RecordSecretRequest |  |
| completed | completed | RecordSecretRequest |  |
| interrupted | interrupted | RecordSecretRequest |  |
| failed | failed | RecordSecretRequest |  |
| cancelled | cancelled | RecordSecretRequest |  |
| rolled_back | rolled_back | RecordSecretRequest |  |
| preparing | preparing | RecordLinkRequest |  |
| queued | queued | RecordLinkRequest |  |
| starting | starting | RecordLinkRequest |  |
| running | running | RecordLinkRequest |  |
| waiting | waiting | RecordLinkRequest |  |
| completed | completed | RecordLinkRequest |  |
| interrupted | interrupted | RecordLinkRequest |  |
| failed | failed | RecordLinkRequest |  |
| cancelled | cancelled | RecordLinkRequest |  |
| rolled_back | rolled_back | RecordLinkRequest |  |
| preparing | preparing | ReportPreparedRunProgress |  |
| queued | queued | HoldQueuedRun |  |
| queued | queued | UnholdQueuedRun |  |
| queued | queued | PositionQueuedRun |  |
| preparing | preparing | RecordDelegatedCompletion |  |
| queued | queued | RecordDelegatedCompletion |  |
| starting | starting | RecordDelegatedCompletion |  |
| running | running | RecordDelegatedCompletion |  |
| waiting | waiting | RecordDelegatedCompletion |  |
| completed | completed | RecordDelegatedCompletion |  |
| interrupted | interrupted | RecordDelegatedCompletion |  |
| failed | failed | RecordDelegatedCompletion |  |
| cancelled | cancelled | RecordDelegatedCompletion |  |
| rolled_back | rolled_back | RecordDelegatedCompletion |  |
| preparing | preparing | AttachDelegatedTask |  |
| queued | queued | AttachDelegatedTask |  |
| starting | starting | AttachDelegatedTask |  |
| running | running | AttachDelegatedTask |  |
| waiting | waiting | AttachDelegatedTask |  |
| completed | completed | AttachDelegatedTask |  |
| interrupted | interrupted | AttachDelegatedTask |  |
| failed | failed | AttachDelegatedTask |  |
| cancelled | cancelled | AttachDelegatedTask |  |
| rolled_back | rolled_back | AttachDelegatedTask |  |

### SubagentStatus (Subagent.status)

States: idle, pending, running, waiting, completed, failed, cancelled, interrupted. Initial: idle, pending, running. Terminal: none.

| From | To | Action | When |
| --- | --- | --- | --- |
| pending | cancelled | StopSubagent | stopped before it started |
| running | cancelled | StopSubagent | stopped while running |
| waiting | cancelled | StopSubagent | stopped while waiting |
| idle | idle | StopSubagent |  |
| completed | completed | StopSubagent |  |
| failed | failed | StopSubagent |  |
| cancelled | cancelled | StopSubagent |  |
| interrupted | interrupted | StopSubagent |  |
| idle | idle | SetDelegatedTaskWakePolicy |  |
| pending | pending | SetDelegatedTaskWakePolicy |  |
| running | running | SetDelegatedTaskWakePolicy |  |
| waiting | waiting | SetDelegatedTaskWakePolicy |  |
| completed | completed | SetDelegatedTaskWakePolicy |  |
| failed | failed | SetDelegatedTaskWakePolicy |  |
| cancelled | cancelled | SetDelegatedTaskWakePolicy |  |
| interrupted | interrupted | SetDelegatedTaskWakePolicy |  |
| idle | idle | AcknowledgeCompletionDelivery |  |
| pending | pending | AcknowledgeCompletionDelivery |  |
| running | running | AcknowledgeCompletionDelivery |  |
| waiting | waiting | AcknowledgeCompletionDelivery |  |
| completed | completed | AcknowledgeCompletionDelivery |  |
| failed | failed | AcknowledgeCompletionDelivery |  |
| cancelled | cancelled | AcknowledgeCompletionDelivery |  |
| interrupted | interrupted | AcknowledgeCompletionDelivery |  |
| idle | idle | DisposeCompletionDelivery |  |
| pending | pending | DisposeCompletionDelivery |  |
| running | running | DisposeCompletionDelivery |  |
| waiting | waiting | DisposeCompletionDelivery |  |
| completed | completed | DisposeCompletionDelivery |  |
| failed | failed | DisposeCompletionDelivery |  |
| cancelled | cancelled | DisposeCompletionDelivery |  |
| interrupted | interrupted | DisposeCompletionDelivery |  |
| completed | completed | StopRemoteDelegatedTask |  |
| failed | failed | StopRemoteDelegatedTask |  |
| cancelled | cancelled | StopRemoteDelegatedTask |  |
| interrupted | interrupted | StopRemoteDelegatedTask |  |
| running | completed | CompleteRemoteDelegatedTask | the other machine reports it finished |
| running | failed | CompleteRemoteDelegatedTask | the other machine reports it failed |
| running | cancelled | CompleteRemoteDelegatedTask | the other machine reports it cancelled |
| running | interrupted | CompleteRemoteDelegatedTask | the other machine reports it interrupted |
| idle | running | ReportSubagentState | the provider wakes it |
| idle | pending | ReportSubagentState | the provider queues it |
| pending | idle | ReportSubagentState | the provider puts it back |
| completed | failed | ReportSubagentState | the child failed after it reported a result |
| pending | running | ReportSubagentState | the provider starts it |
| running | waiting | ReportSubagentState | it waits for an answer |
| waiting | running | ReportSubagentState | it resumes |
| running | completed | ReportSubagentState | the child finished |
| running | failed | ReportSubagentState | the child failed |
| running | interrupted | ReportSubagentState | the child was interrupted |
| running | cancelled | ReportSubagentState | the child was cancelled |
| running | pending | ReportSubagentState | it goes back to waiting its turn |
| completed | running | ReportSubagentState | a follow-up wakes a finished child |
| cancelled | running | ReportSubagentState | a follow-up wakes a cancelled child |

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
| ready | stopped | EndProviderSession | the provider ended after the server asked it to stop |
| error | stopped | EndProviderSession | the provider ended after failing while the server asked it to stop |
| stopped | starting | RestartProviderSession | the thread is used again |
| error | starting | RestartProviderSession | recovery |
| stopped | ready | ReattachProviderSession | the thread is used again and the provider is ready at once |
| error | ready | ReattachProviderSession | recovery, and the provider is ready at once |
| error | stopped | ReleaseProviderSession | released after an error |

### ProviderTurnStatus (ProviderTurn.status)

States: pending, running, completed, interrupted, failed, cancelled. Initial: pending, running. Terminal: completed, interrupted, failed, cancelled.

| From | To | Action | When |
| --- | --- | --- | --- |
| new | pending | OpenProviderTurn | the provider queued it |
| new | running | OpenProviderTurn | the provider started it at once |
| new | completed | OpenProviderTurn | it finished before this session saw it (Codex, after a provider switch) |
| pending | running | StartProviderTurn |  |
| pending | completed | CompleteProviderTurn | it finished before it was seen running |
| running | completed | CompleteProviderTurn | it finished |
| pending | interrupted | InterruptProviderTurn | stopped before it ran |
| running | interrupted | InterruptProviderTurn | stopped while running |
| pending | failed | FailProviderTurn | it never ran |
| running | failed | FailProviderTurn | it failed while running |
| pending | cancelled | CancelProviderTurn | cancelled before it ran |
| running | cancelled | CancelProviderTurn | cancelled while running |

### CheckpointStatus (Checkpoint.status)

States: ready, missing, error, stale. Initial: ready, missing, error. Terminal: none.

| From | To | Action | When |
| --- | --- | --- | --- |
| new | ready | CaptureCheckpoint |  |
| ready | ready | RollBackToCheckpoint |  |
| ready | stale | SupersedeCheckpoint | a rollback went past it |
| error | stale | SupersedeCheckpoint | a rollback went past a failed capture |
| stale | ready | RecaptureCheckpoint | the same point is captured again |
| missing | error | RecaptureCheckpoint | the capture was tried again and failed |

## Action types

| Action | On | Who | Command | Valid in | Refused with | Sets | Emits |
| --- | --- | --- | --- | --- | --- | --- | --- |
| OpenRuntimeRequest | RuntimeRequest | provider |  | new |  |  | runtime-request.updated |
| RespondToRuntimeRequest | RuntimeRequest | user | `runtime-request.respond` | pending | NotResumable, FeedbackNotAllowed | status, resolvedAt, decision, feedback | runtime-request.updated, node.updated, turn-item.updated |
| DismissUserInput | RuntimeRequest | user | `thread.user-input.dismiss` | pending | NeedsAnswer | status, resolvedAt, decision | runtime-request.updated |
| ReopenRuntimeRequest | RuntimeRequest | provider |  | resolved |  | status, resolvedAt, decision | runtime-request.updated |
| CancelRuntimeRequest | RuntimeRequest | system |  | pending |  | status | runtime-request.updated |
| ExpireRuntimeRequest | RuntimeRequest | system |  | pending |  | status | runtime-request.updated |
| DeliverRuntimeRequestResponse | RuntimeRequest | system |  | resolved | NotResumable |  |  |
| FailRuntimeRequestDelivery | RuntimeRequest | system | `runtime-request.delivery.fail` | pending, resolved, expired, cancelled |  |  | turn-item.updated |
| CreateThread | Thread | user, provider, system | `thread.create` | new |  |  | thread.created |
| ArchiveThread | Thread | user | `thread.archive` | active |  | archivedAt, updatedAt | thread.archived |
| UnarchiveThread | Thread | user | `thread.unarchive` | archived |  | archivedAt, updatedAt | thread.unarchived |
| DeleteThread | Thread | user | `thread.delete` | active, archived |  | deletedAt | thread.deleted |
| SettleThread | Thread | user, system | `thread.settle` | active |  | settledOverride, settledAt, unsettledAt, pinnedAt, pinOrderKey, activeOrderKey, snoozedUntil, snoozedAt, updatedAt | thread.settled |
| UnsettleThread | Thread | user | `thread.unsettle` | active |  | settledOverride, settledAt, unsettledAt, updatedAt | thread.unsettled |
| SnoozeThread | Thread | user | `thread.snooze` | active |  | snoozedUntil, snoozedAt, updatedAt | thread.snoozed |
| UnsnoozeThread | Thread | user, system | `thread.unsnooze` | active |  | snoozedUntil, snoozedAt, lastSnoozeWakeAt, updatedAt | thread.unsnoozed |
| SetThreadAutoSettle | Thread | user | `thread.auto-settle.set` | active |  | autoSettleDisabledAt, updatedAt | thread.auto-settle-set |
| PinThread | Thread | user | `thread.pin` | active |  | pinnedAt, pinOrderKey, settledOverride, settledAt, snoozedUntil, snoozedAt, lastSnoozeWakeAt, updatedAt | thread.pinned |
| UnpinThread | Thread | user | `thread.unpin` | active |  | pinnedAt, pinOrderKey, updatedAt | thread.unpinned |
| ReorderPinnedThread | Thread | user | `thread.pin.reorder` | active | NotPinned | pinOrderKey, updatedAt | thread.pin-reordered |
| ReorderActiveThread | Thread | user | `thread.active.reorder` | active | NotActive | activeOrderKey | thread.active-reordered |
| SyncThreadPullRequest | Thread | system | `thread.pull-request.sync` | active |  | updatedAt | thread.pull-request-synced |
| VisitThread | Thread | user | `thread.visit` | active, archived |  | lastVisitedAt | thread.visited |
| MarkThreadUnread | Thread | user | `thread.mark-unread` | active, archived |  | lastVisitedAt | thread.marked-unread |
| UpdateThreadMetadata | Thread | user, system | `thread.metadata.update` | active, archived |  | title, updatedAt | thread.metadata-updated |
| CompleteThreadTitleRegeneration | Thread | system | `thread.title.regeneration.complete` | active, archived |  | title, updatedAt | thread.metadata-updated |
| LinkThreadPullRequest | Thread | user, provider | `thread.pull-request.link` | active, archived |  | updatedAt | thread.pull-request-synced |
| UnlinkThreadPullRequest | Thread | user, provider | `thread.pull-request.unlink` | active, archived |  | updatedAt | thread.pull-request-synced |
| SyncThreadPullRequestLink | Thread | system | `thread.pull-request-link.sync` | active, archived |  |  | thread.pull-request-link-updated |
| WatchThreadPullRequest | Thread | user, provider | `thread.pull-request.watch` | active, archived |  | updatedAt | thread.pull-request-synced |
| SyncThreadPullRequestWatch | Thread | system | `thread.pull-request-watch.sync` | active, archived |  |  | thread.pull-request-link-updated |
| SetThreadRuntimeMode | Thread | user | `thread.runtime-mode.set` | active, archived |  | updatedAt | thread.runtime-mode-updated |
| SetThreadInteractionMode | Thread | user | `thread.interaction-mode.set` | active, archived |  | updatedAt | thread.interaction-mode-updated |
| SetThreadModelSelection | Thread | user | `thread.model-selection.set` | active, archived |  | providerInstanceId, updatedAt | thread.model-selection-updated, thread.provider-switched |
| SwitchThreadProvider | Thread | user | `provider.switch` | active, archived |  | providerInstanceId, updatedAt | thread.provider-switched |
| OpenGuestShare | Thread | user | `thread.guest-share.open` | active, archived |  | updatedAt | thread.guest-share-updated |
| RedeemGuestShare | Thread | user | `thread.guest-share.redeem` | active, archived |  | updatedAt | thread.guest-share-updated |
| CloseGuestShare | Thread | user | `thread.guest-share.close` | active, archived |  | updatedAt | thread.guest-share-updated |
| SubmitGuestMessage | Thread | user | `thread.guest-message.submit` | active, archived |  | updatedAt | thread.guest-share-updated |
| DismissGuestMessage | Thread | user | `thread.guest-message.dismiss` | active, archived |  | updatedAt | thread.guest-share-updated |
| AutoSettleThread | Thread | system | `thread.auto-settle` | active |  |  | thread.settled |
| ResumeQueue | Thread | user | `queue.resume` | active |  |  | run.updated, thread.metadata-updated |
| StopThread | Thread | user | `thread.stop` | active, archived |  |  | turn-item.updated, thread.metadata-updated, run.updated, thread.pull-request-synced, subagent.updated, node.updated |
| FailCheckpointRollback | Thread | system | `checkpoint.rollback.fail` | active, archived |  |  | thread.metadata-updated |
| ForkThread | Thread | user, provider | `thread.fork` | active, archived, deleted |  |  | thread.created, context-transfer.created |
| MergeBackThread | Thread | user, provider | `thread.merge_back` | active, archived, deleted |  |  | context-transfer.updated, context-transfer.created |
| RecordCreatedThread | Thread | provider | `thread.created.record` | active, archived, deleted |  |  | turn-item.updated |
| SettleBackgroundWork | Thread | system | `thread.background-work.settle` | active, archived, deleted |  |  | provider-turn.updated, run-attempt.updated, provider-thread.updated, message.updated, runtime-request.updated, turn-item.updated |
| DispatchMessage | Run | user, system | `message.dispatch` | new |  |  | run.created, message.updated |
| StartQueuedRun | Run | user | `queued-run.start` | queued |  | queueHeld | run.updated |
| PromoteQueuedRunToSteer | Run | user | `queued-message.promote-to-steer` | queued |  | status, completedAt, queuePosition | run.updated, run-attempt.updated, node.updated |
| ReorderQueuedRun | Run | user | `queued-run.reorder` | queued |  | queuePosition | run.updated |
| RequestDelegatedTask | Run | provider | `delegated_task.request` | preparing, starting, running, waiting |  |  | thread.created, node.updated, subagent.updated, turn-item.updated, context-transfer.created |
| RequestRemoteDelegatedTask | Run | system | `delegated_task.remote.request` | preparing, starting, running, waiting |  |  | node.updated, subagent.updated, turn-item.updated |
| AcceptNotificationDelivery | Run | system | `notification.delivery.accept` | preparing, queued, starting, running, waiting, completed, interrupted, failed, cancelled, rolled_back |  |  | subagent.updated, run.updated, thread.metadata-updated |
| RecordSecretRequest | Run | system | `secret_request.record` | preparing, queued, starting, running, waiting, completed, interrupted, failed, cancelled, rolled_back | NotRoot |  | turn-item.updated |
| RecordLinkRequest | Run | system | `link_request.record` | preparing, queued, starting, running, waiting, completed, interrupted, failed, cancelled, rolled_back |  |  | turn-item.updated |
| ReleaseQueuedRun | Run | system |  | queued |  | status, providerThreadId, ordinal, queuePosition, startedAt, contextHandoffId, workStartedAt | run.updated |
| CancelQueuedRun | Run | user, system | `queued-run.cancel` | queued |  | status, completedAt, queuePosition | run.updated |
| HoldQueuedRun | Run | system |  | queued |  | queueHeld | run.updated |
| UnholdQueuedRun | Run | system |  | queued |  | queueHeld | run.updated |
| PositionQueuedRun | Run | system |  | queued |  | queuePosition | run.updated |
| RecordDelegatedCompletion | Run | system |  | preparing, queued, starting, running, waiting, completed, interrupted, failed, cancelled, rolled_back |  | delegatedCompletion | run.updated |
| AttachDelegatedTask | Run | system |  | preparing, queued, starting, running, waiting, completed, interrupted, failed, cancelled, rolled_back |  | delegatedTaskId | run.updated |
| EditQueuedRun | Run | user | `queued-run.edit` | queued |  |  | message.updated, turn-item.updated |
| ReportPreparedRunProgress | Run | system | `prepared-run.progress` | preparing |  |  | turn-item.updated |
| ReleasePreparedRun | Run | system | `prepared-run.release` | preparing |  | status | run.updated |
| FailPreparedRun | Run | system | `prepared-run.fail` | preparing |  | status, completedAt | run.updated |
| RetryPreparedRun | Run | user | `prepared-run.retry` | failed |  | status, completedAt | run.updated |
| BeginRun | Run | provider |  | starting |  | status, startedAt | run.updated |
| AwaitRun | Run | provider |  | running, starting |  | status | run.updated |
| ResumeRun | Run | provider |  | waiting |  | status | run.updated |
| CompleteRun | Run | provider |  | running, waiting, starting, preparing |  | status, completedAt, checkpointId | run.updated |
| FailRun | Run | provider, system |  | starting, running, queued, interrupted, cancelled |  | status, completedAt, queuePosition | run.updated |
| InterruptRun | Run | user, system | `run.interrupt` | preparing, starting, running, waiting, completed |  | status, completedAt | run.updated |
| AdoptRun | Run | provider, system |  | new |  |  | run.created |
| CancelRun | Run | system |  | preparing, starting, running, waiting |  | status, completedAt, queuePosition | run.updated |
| RestartRun | Run | user, system |  | running |  | status, providerInstanceId, modelSelection, providerThreadId, userMessageId, rootNodeId, activeAttemptId, contextHandoffId | run.updated |
| ReopenRun | Run | provider |  | completed, failed |  | status, completedAt | run.updated |
| RollBackRun | Run | system |  | completed, interrupted, failed, cancelled |  | status, completedAt | run.updated |
| StopSubagent | Subagent | user | `subagent.stop` | pending, running, waiting, idle, completed, failed, cancelled, interrupted |  | status | subagent.updated, node.updated, turn-item.updated |
| SetDelegatedTaskWakePolicy | Subagent | provider | `delegated_task.wake-policy` | idle, pending, running, waiting, completed, failed, cancelled, interrupted |  |  | subagent.updated, run.updated, message.updated |
| AcknowledgeCompletionDelivery | Subagent | user, system | `delegated_task.completion-delivery.acknowledge` | idle, pending, running, waiting, completed, failed, cancelled, interrupted |  |  | subagent.updated, run.updated, message.updated |
| DisposeCompletionDelivery | Subagent | user, system | `delegated_task.completion-delivery.dispose` | idle, pending, running, waiting, completed, failed, cancelled, interrupted |  |  | subagent.updated, run.updated, message.updated |
| CompleteRemoteDelegatedTask | Subagent | system | `delegated_task.remote.complete` | running |  | status | subagent.updated, run.updated, message.updated, node.updated, turn-item.updated |
| ReportSubagentState | Subagent | provider, system |  | idle, pending, completed, running, waiting, cancelled |  | status | subagent.updated |
| StopRemoteDelegatedTask | Subagent | system | `delegated_task.remote.stop` | completed, failed, cancelled, interrupted |  |  | subagent.updated |
| AttachProviderSession | ProviderSession | system |  | new |  |  | provider-session.attached |
| ReadyProviderSession | ProviderSession | provider |  | starting |  | status | provider-session.updated |
| BeginProviderWork | ProviderSession | provider |  | ready |  | status | provider-session.updated |
| PauseProviderWork | ProviderSession | provider |  | running |  | status | provider-session.updated |
| ContinueProviderWork | ProviderSession | provider |  | waiting |  | status | provider-session.updated |
| FinishProviderWork | ProviderSession | provider |  | running, waiting |  | status | provider-session.updated |
| ReleaseProviderSession | ProviderSession | user, system | `provider-session.detach` | starting, ready, running, waiting, error |  | status, lastError, updatedAt | provider-session.detached, provider-session.updated |
| ReattachProviderSession | ProviderSession | system |  | stopped, error |  | status, lastError | provider-session.attached |
| FailProviderSession | ProviderSession | provider, system |  | starting, ready, running, waiting |  | status, lastError | provider-session.updated |
| EndProviderSession | ProviderSession | provider |  | ready, error |  | status, lastError | provider-session.updated |
| RestartProviderSession | ProviderSession | system |  | stopped, error |  | status, lastError | provider-session.updated |
| OpenProviderTurn | ProviderTurn | provider, system |  | new |  |  | provider-turn.updated |
| StartProviderTurn | ProviderTurn | provider |  | pending |  | status, startedAt | provider-turn.updated |
| CompleteProviderTurn | ProviderTurn | provider |  | pending, running |  | status, completedAt | provider-turn.updated |
| InterruptProviderTurn | ProviderTurn | provider, system |  | pending, running |  | status, completedAt | provider-turn.updated |
| FailProviderTurn | ProviderTurn | provider |  | pending, running |  | status, completedAt | provider-turn.updated |
| CancelProviderTurn | ProviderTurn | provider, system |  | pending, running |  | status, completedAt | provider-turn.updated |
| CaptureCheckpoint | Checkpoint | system |  | new |  |  | checkpoint.captured |
| RollBackToCheckpoint | Checkpoint | user | `checkpoint.rollback` | ready |  |  | thread.metadata-updated, checkpoint.rollback-requested |
| RecaptureCheckpoint | Checkpoint | system |  | stale, missing |  | status | checkpoint.captured |
| SupersedeCheckpoint | Checkpoint | system |  | ready, error |  | status | checkpoint.captured |

## Events

| Event | Type | Carries | Emitted by |
| --- | --- | --- | --- |
| ThreadCreated | `thread.created` | Thread | CreateThread, ForkThread, RequestDelegatedTask |
| ThreadArchived | `thread.archived` | Thread | ArchiveThread |
| ThreadUnarchived | `thread.unarchived` | Thread | UnarchiveThread |
| ThreadDeleted | `thread.deleted` | Thread | DeleteThread |
| ThreadSettled | `thread.settled` | Thread | SettleThread, AutoSettleThread |
| ThreadUnsettled | `thread.unsettled` | Thread | UnsettleThread |
| ThreadSnoozed | `thread.snoozed` | Thread | SnoozeThread |
| ThreadUnsnoozed | `thread.unsnoozed` | Thread | UnsnoozeThread |
| ThreadAutoSettleSet | `thread.auto-settle-set` | Thread | SetThreadAutoSettle |
| ThreadPinned | `thread.pinned` | Thread | PinThread |
| ThreadUnpinned | `thread.unpinned` | Thread | UnpinThread |
| ThreadPinReordered | `thread.pin-reordered` | Thread | ReorderPinnedThread |
| ThreadActiveReordered | `thread.active-reordered` | Thread | ReorderActiveThread |
| ThreadVisited | `thread.visited` | Thread | VisitThread |
| ThreadMarkedUnread | `thread.marked-unread` | Thread | MarkThreadUnread |
| ThreadMetadataUpdated | `thread.metadata-updated` | Thread | UpdateThreadMetadata, CompleteThreadTitleRegeneration, ResumeQueue, StopThread, FailCheckpointRollback, AcceptNotificationDelivery, RollBackToCheckpoint |
| ThreadPullRequestSynced | `thread.pull-request-synced` | Thread | SyncThreadPullRequest, LinkThreadPullRequest, UnlinkThreadPullRequest, WatchThreadPullRequest, StopThread |
| ThreadPullRequestLinkUpdated | `thread.pull-request-link-updated` |  | SyncThreadPullRequestLink, SyncThreadPullRequestWatch |
| ThreadRuntimeModeUpdated | `thread.runtime-mode-updated` | Thread | SetThreadRuntimeMode |
| ThreadInteractionModeUpdated | `thread.interaction-mode-updated` | Thread | SetThreadInteractionMode |
| ThreadModelSelectionUpdated | `thread.model-selection-updated` | Thread | SetThreadModelSelection |
| ThreadProviderSwitched | `thread.provider-switched` | Thread | SetThreadModelSelection, SwitchThreadProvider |
| ThreadGuestShareUpdated | `thread.guest-share-updated` | Thread | OpenGuestShare, RedeemGuestShare, CloseGuestShare, SubmitGuestMessage, DismissGuestMessage |
| RunCreated | `run.created` | Run | DispatchMessage, AdoptRun |
| RunUpdated | `run.updated` | Run | ResumeQueue, StopThread, StartQueuedRun, PromoteQueuedRunToSteer, ReorderQueuedRun, AcceptNotificationDelivery, ReleaseQueuedRun, CancelQueuedRun, HoldQueuedRun, UnholdQueuedRun, PositionQueuedRun, RecordDelegatedCompletion, AttachDelegatedTask, ReleasePreparedRun, FailPreparedRun, RetryPreparedRun, BeginRun, AwaitRun, ResumeRun, CompleteRun, FailRun, InterruptRun, CancelRun, RestartRun, ReopenRun, RollBackRun, SetDelegatedTaskWakePolicy, AcknowledgeCompletionDelivery, DisposeCompletionDelivery, CompleteRemoteDelegatedTask |
| RunAttemptUpdated | `run-attempt.updated` | RunAttempt | SettleBackgroundWork, PromoteQueuedRunToSteer |
| NodeUpdated | `node.updated` | ExecutionNode | RespondToRuntimeRequest, StopThread, PromoteQueuedRunToSteer, RequestDelegatedTask, RequestRemoteDelegatedTask, StopSubagent, CompleteRemoteDelegatedTask |
| MessageUpdated | `message.updated` | Message | SettleBackgroundWork, DispatchMessage, EditQueuedRun, SetDelegatedTaskWakePolicy, AcknowledgeCompletionDelivery, DisposeCompletionDelivery, CompleteRemoteDelegatedTask |
| TurnItemUpdated | `turn-item.updated` | TurnItem | RespondToRuntimeRequest, FailRuntimeRequestDelivery, StopThread, RecordCreatedThread, SettleBackgroundWork, RequestDelegatedTask, RequestRemoteDelegatedTask, RecordSecretRequest, RecordLinkRequest, EditQueuedRun, ReportPreparedRunProgress, StopSubagent, CompleteRemoteDelegatedTask |
| SubagentUpdated | `subagent.updated` | Subagent | StopThread, RequestDelegatedTask, RequestRemoteDelegatedTask, AcceptNotificationDelivery, StopSubagent, SetDelegatedTaskWakePolicy, AcknowledgeCompletionDelivery, DisposeCompletionDelivery, CompleteRemoteDelegatedTask, ReportSubagentState, StopRemoteDelegatedTask |
| ProviderSessionAttached | `provider-session.attached` | ProviderSession | AttachProviderSession, ReattachProviderSession |
| ProviderSessionUpdated | `provider-session.updated` | ProviderSession | ReadyProviderSession, BeginProviderWork, PauseProviderWork, ContinueProviderWork, FinishProviderWork, ReleaseProviderSession, FailProviderSession, EndProviderSession, RestartProviderSession |
| ProviderSessionDetached | `provider-session.detached` |  | ReleaseProviderSession |
| ProviderThreadUpdated | `provider-thread.updated` | ProviderThread | SettleBackgroundWork |
| ProviderTurnUpdated | `provider-turn.updated` | ProviderTurn | SettleBackgroundWork, OpenProviderTurn, StartProviderTurn, CompleteProviderTurn, InterruptProviderTurn, FailProviderTurn, CancelProviderTurn |
| RuntimeRequestUpdated | `runtime-request.updated` | RuntimeRequest | OpenRuntimeRequest, RespondToRuntimeRequest, DismissUserInput, ReopenRuntimeRequest, CancelRuntimeRequest, ExpireRuntimeRequest, SettleBackgroundWork |
| CheckpointCaptured | `checkpoint.captured` | Checkpoint | CaptureCheckpoint, RecaptureCheckpoint, SupersedeCheckpoint |
| CheckpointRollbackRequested | `checkpoint.rollback-requested` |  | RollBackToCheckpoint |
| CheckpointScopeCreated | `checkpoint-scope.created` | CheckpointScope |  |
| ContextTransferCreated | `context-transfer.created` |  | ForkThread, MergeBackThread, RequestDelegatedTask |
| ContextTransferUpdated | `context-transfer.updated` |  | MergeBackThread |

## Functions (derived values)

| Name | On | Type | Definition |
| --- | --- | --- | --- |
| isAnswerable | RuntimeRequest | `boolean` | `it.status === "pending" && it.responseCapability.type !== "not_resumable"` |
| answerRoute | RuntimeRequest | `"provider" \| "message" \| "none"` | `it.responseCapability.type === "live" ? "provider" : it.responseCapability.type === "message" ? "message" : "none"` |
| presence | Thread | `"active" \| "archived" \| "deleted"` | `it.deletedAt !== null ? "deleted" : it.archivedAt !== null ? "archived" : "active"` |
| isBlocking | Run | `boolean` | `it.status === "preparing" \|\| it.status === "starting" \|\| it.status === "running" \|\| it.status === "waiting"` |
| isQueued | Run | `boolean` | `it.status === "queued"` |
| isStopped | Run | `boolean` | `it.status === "interrupted" \|\| it.status === "cancelled"` |
| isSettingUp | Run | `boolean` | `it.status === "preparing" \|\| it.status === "starting"` |
| isLive | ProviderSession | `boolean` | `it.status !== "stopped" && it.status !== "error"` |
| hasDiff | Checkpoint | `boolean` | `it.status === "ready"` |

## Interfaces (shapes)

| Shape | Properties | Implemented by |
| --- | --- | --- |
| Started | startedAt: DateTime.Utc \| null, completedAt: DateTime.Utc \| null | Run, RunAttempt, ExecutionNode, ProviderTurn |
| InThread | threadId: ThreadId | Run, ExecutionNode, Message, TurnItem, CheckpointScope, Checkpoint, Subagent |
