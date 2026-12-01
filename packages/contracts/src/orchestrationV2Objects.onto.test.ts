// Wire compatibility of the schemas lowered from orchestrationV2Objects.onto.
// `Old*` below are the hand-written schemas as they were before the move,
// kept here only as the oracle: for generated values, the lowered schema must
// write the same bytes and read them back to the same value.
import { assert, it } from "@effect/vitest";
import * as Schema from "effect/Schema";

import { AuthMcpClientAccess } from "./auth.vibe";
import {
  CheckpointId,
  CheckpointRef,
  CheckpointScopeId,
  CommandId,
  EnvironmentId,
  EventId,
  IsoDateTime,
  MessageId,
  NodeId,
  NonNegativeInt,
  PositiveInt,
  ProjectId,
  ProviderSessionId,
  ProviderThreadId,
  ProviderTurnId,
  RawEventId,
  RunId,
  RuntimeRequestId,
  ThreadId,
  TrimmedNonEmptyString,
  TurnItemId,
} from "./baseSchemas.vibe";
import { ProviderDriverKind, ProviderInstanceId } from "./providerInstance.vibe";
import {
  ProviderApprovalDecision,
  ProviderRequestKind,
  ProviderUserInputAnswers,
} from "./providerPolicy.vibe";
import * as Contracts from "./index.ts";
import * as Lowered from "./orchestrationV2Objects.onto.vibe";

const OldNativeRefStrength = Schema.Literals(["strong", "weak", "none"]);

const OldOrchestrationV2ProviderRef = Schema.Struct({
  driver: ProviderDriverKind,
  nativeId: Schema.NullOr(TrimmedNonEmptyString),
  strength: OldNativeRefStrength,
  fingerprint: Schema.optional(TrimmedNonEmptyString),
  ordinal: Schema.optional(NonNegativeInt),
});

const OldOrchestrationV2CheckpointScope = Schema.Struct({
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
});

const OldOrchestrationV2ProviderSessionDetached = Schema.Struct({
  providerSessionId: ProviderSessionId,
  detachedAt: Schema.DateTimeUtc,
  reason: Schema.optional(Schema.String),
});

const OldOrchestrationV2RuntimeRequest = Schema.Struct({
  id: RuntimeRequestId,
  nodeId: NodeId,
  providerTurnId: Schema.NullOr(ProviderTurnId),
  nativeRequestRef: Schema.NullOr(OldOrchestrationV2ProviderRef),
  kind: Schema.Union([
    ProviderRequestKind,
    Schema.Literals(["dynamic_tool_call", "user_input", "auth_refresh"]),
  ]),
  status: Schema.Literals(["pending", "resolved", "expired", "cancelled"]),
  responseCapability: Schema.Union([
    Schema.Struct({
      type: Schema.Literal("live"),
      providerSessionId: ProviderSessionId,
      supportsFeedback: Schema.optional(Schema.Boolean),
    }),
    Schema.Struct({ type: Schema.Literal("message") }),
    Schema.Struct({ type: Schema.Literal("not_resumable"), reason: Schema.String }),
  ]),
  createdAt: Schema.DateTimeUtc,
  resolvedAt: Schema.NullOr(Schema.DateTimeUtc),
  decision: Schema.optional(ProviderApprovalDecision),
  feedback: Schema.optional(Schema.String),
  answers: Schema.optional(ProviderUserInputAnswers),
});

const OldOrchestrationV2CheckpointFileSummary = Schema.Struct({
  path: TrimmedNonEmptyString,
  kind: TrimmedNonEmptyString,
  additions: NonNegativeInt,
  deletions: NonNegativeInt,
});

const OldOrchestrationV2Checkpoint = Schema.Struct({
  id: CheckpointId,
  threadId: ThreadId,
  scopeId: CheckpointScopeId,
  runId: Schema.NullOr(RunId),
  nodeId: NodeId,
  parentCheckpointId: Schema.NullOr(CheckpointId),
  ordinalWithinScope: NonNegativeInt,
  appRunOrdinal: Schema.NullOr(PositiveInt),
  ref: CheckpointRef,
  status: Schema.Literals(["ready", "missing", "error", "stale"]),
  files: Schema.Array(OldOrchestrationV2CheckpointFileSummary),
  capturedAt: Schema.DateTimeUtc,
});

// The schemas moved by the second, mechanical pass, in their old order.
const OldOrchestrationV2Actor = Schema.Literals(["user", "agent", "system"]);

const OldOrchestrationV2CreationSource = Schema.Literals([
  "web",
  "mobile",
  "mcp",
  "provider",
  "server",
]);

const OldOrchestrationV2ThreadHistoryOrigin = Schema.Literals(["native", "v1_import"]);

const OldOrchestrationV2LinkOrigin = Schema.Struct({
  sessionId: TrimmedNonEmptyString,
  label: Schema.String,
  access: Schema.optional(AuthMcpClientAccess),
});

const OldOrchestrationV2DelegatedFrom = Schema.Struct({
  environmentId: EnvironmentId,
  threadId: ThreadId,
  title: Schema.String,
});

const OldOrchestrationV2AppThreadLineage = Schema.Struct({
  parentThreadId: Schema.NullOr(ThreadId),
  relationshipToParent: Schema.NullOr(Schema.Literals(["fork", "subagent"])),
  rootThreadId: ThreadId,
});

const OldOrchestrationV2ContextTransferType = Schema.Literals([
  "fork",
  "provider_handoff",
  "merge_back",
  "subagent_spawn",
  "subagent_result",
]);

const OldOrchestrationV2ContextSourcePoint = Schema.Struct({
  threadId: ThreadId,
  runId: Schema.optional(RunId),
  checkpointId: Schema.optional(CheckpointId),
  turnItemId: Schema.optional(TurnItemId),
  providerThreadRef: Schema.optional(OldOrchestrationV2ProviderRef),
  providerTurnRef: Schema.optional(OldOrchestrationV2ProviderRef),
});

const OldOrchestrationV2ProviderTurnTokenUsage = Schema.Struct({
  usedTokens: NonNegativeInt,
  maxTokens: Schema.optional(Schema.NullOr(NonNegativeInt)),
  inputTokens: Schema.optional(NonNegativeInt),
  cachedInputTokens: Schema.optional(NonNegativeInt),
  outputTokens: Schema.optional(NonNegativeInt),
  reasoningOutputTokens: Schema.optional(NonNegativeInt),
  promptCacheTtlMs: Schema.optional(PositiveInt),
  autoCompactThreshold: Schema.optional(PositiveInt),
  promptCacheExpiresAt: Schema.optional(Schema.String),
  updatedAt: Schema.String,
});

const OldOrchestrationV2SessionCapabilities = Schema.Struct({
  supportsMultipleProviderThreadsPerSession: Schema.Boolean,
  supportsModelSwitchInSession: Schema.Boolean,
  supportsProviderSwitchingViaHandoff: Schema.Boolean,
  supportsRuntimeModeSwitchInSession: Schema.Boolean,
  pendingRequestsSurviveRestart: Schema.Boolean,
});

const OldOrchestrationV2ThreadCapabilities = Schema.Struct({
  canCreateEmptyThread: Schema.Boolean,
  canReadThreadSnapshot: Schema.Boolean,
  canRollbackThread: Schema.Boolean,
  canForkThread: Schema.Boolean,
  canForkFromTurn: Schema.Boolean,
  canForkFromSubagentThread: Schema.Boolean,
  exposesNativeThreadId: Schema.Boolean,
});

const OldOrchestrationV2StreamingCapabilities = Schema.Struct({
  streamsAssistantText: Schema.Boolean,
  streamsReasoning: Schema.Boolean,
  streamsToolOutput: Schema.Boolean,
  streamsPlanText: Schema.Boolean,
  emitsMessageCompleted: Schema.Boolean,
});

const OldOrchestrationV2ToolCapabilities = Schema.Struct({
  exposesToolItemIds: Schema.Boolean,
  emitsToolStarted: Schema.Boolean,
  emitsToolCompleted: Schema.Boolean,
  emitsToolOutput: Schema.Boolean,
  supportsMcpTools: Schema.Boolean,
  supportsDynamicToolCallbacks: Schema.Boolean,
});

const OldOrchestrationV2ApprovalCapabilities = Schema.Struct({
  supportsCommandApproval: Schema.Boolean,
  supportsFileReadApproval: Schema.Boolean,
  supportsFileChangeApproval: Schema.Boolean,
  supportsApplyPatchApproval: Schema.Boolean,
  approvalsHaveNativeRequestIds: Schema.Boolean,
  approvalCallbacksAreLiveOnly: Schema.Boolean,
  approvalsCanOriginateFromSubagents: Schema.Boolean,
});

const OldOrchestrationV2PlanningCapabilities = Schema.Struct({
  emitsPlanUpdated: Schema.Boolean,
  emitsTodoList: Schema.Boolean,
  emitsProposedPlan: Schema.Boolean,
  supportsStructuredQuestions: Schema.Boolean,
  planDeltasHaveItemIds: Schema.Boolean,
});

const OldOrchestrationV2SubagentCapabilities = Schema.Struct({
  supportsSubagents: Schema.Boolean,
  exposesSubagentThreadIds: Schema.Boolean,
  emitsSubagentLifecycle: Schema.Boolean,
  canWaitForSubagents: Schema.Boolean,
  canCloseSubagents: Schema.Boolean,
  canForkSubagentThread: Schema.Boolean,
});

const OldOrchestrationV2ContextCapabilities = Schema.Struct({
  acceptsSystemContext: Schema.Boolean,
  acceptsDeveloperContext: Schema.Boolean,
  acceptsSyntheticUserContext: Schema.Boolean,
  canGenerateSummaries: Schema.Boolean,
  canConsumeHandoffSummaries: Schema.Boolean,
  supportsDeltaHandoff: Schema.Boolean,
  supportsFullThreadHandoff: Schema.Boolean,
  maxRecommendedHandoffChars: Schema.NullOr(PositiveInt),
});

const OldOrchestrationV2CheckpointCapabilities = Schema.Struct({
  appCanCheckpointFilesystem: Schema.Boolean,
  supportsNestedCheckpointScopes: Schema.Boolean,
  providerCanRollbackConversation: Schema.Boolean,
  providerRollbackReturnsSnapshot: Schema.Boolean,
  providerCanReadConversationSnapshot: Schema.Boolean,
});

const OldOrchestrationV2RuntimePolicyCapabilities = Schema.Struct({
  enforcement: Schema.Literals(["native", "client-boundary"]),
});

const OldOrchestrationV2IdentityCapabilities = Schema.Struct({
  nativeThreadIds: OldNativeRefStrength,
  nativeTurnIds: OldNativeRefStrength,
  nativeItemIds: OldNativeRefStrength,
  nativeRequestIds: OldNativeRefStrength,
});

const OldOrchestrationV2LimitRecovery = Schema.Struct({
  requestId: Schema.optional(CommandId),
  runId: RunId,
  resetAt: IsoDateTime,
  autoResume: Schema.Boolean,
  snooze: Schema.optional(Schema.Boolean),
});

const OldOrchestrationV2RunStatus = Schema.Literals([
  "preparing",
  "queued",
  "starting",
  "running",
  "waiting",
  "completed",
  "interrupted",
  "failed",
  "cancelled",
  "rolled_back",
]);

const OldOrchestrationV2DelegatedCompletionTaskDeliveryState = Schema.Literals([
  "pending",
  "claimed",
  "acknowledged",
  "delivered",
  "disposed",
]);

const OldOrchestrationV2DelegatedCompletionTaskDelivery = Schema.Struct({
  state: OldOrchestrationV2DelegatedCompletionTaskDeliveryState,
  observedByRunId: Schema.NullOr(RunId),
});

const OldOrchestrationV2DelegatedCompletionDelivery = Schema.Struct({
  generation: PositiveInt,
  messageId: MessageId,
  taskIds: Schema.Array(NodeId),
});

const OldOrchestrationV2DelegatedCompletionCohort = Schema.Struct({
  disposition: Schema.Literals(["open", "stopped", "disposed"]),
  nextGeneration: PositiveInt,
  delivery: Schema.NullOr(OldOrchestrationV2DelegatedCompletionDelivery),
});

const OldOrchestrationV2WorkflowPhase = Schema.Struct({
  index: NonNegativeInt,
  title: TrimmedNonEmptyString,
});

const OldOrchestrationV2WorkflowAgent = Schema.Struct({
  index: NonNegativeInt,
  label: TrimmedNonEmptyString,
  agentId: Schema.optional(TrimmedNonEmptyString),
  childThreadId: Schema.optional(ThreadId),
  state: Schema.Literals(["queued", "running", "completed", "failed"]),
  phaseIndex: Schema.optional(NonNegativeInt),
  phaseTitle: Schema.optional(TrimmedNonEmptyString),
  model: Schema.optional(TrimmedNonEmptyString),
  attempt: Schema.optional(NonNegativeInt),
  totalTokens: Schema.optional(NonNegativeInt),
  toolCalls: Schema.optional(NonNegativeInt),
  durationMs: Schema.optional(NonNegativeInt),
  queuedAt: Schema.optional(NonNegativeInt),
  startedAt: Schema.optional(NonNegativeInt),
  completedAt: Schema.optional(NonNegativeInt),
  prompt: Schema.optional(Schema.NonEmptyString),
  result: Schema.optional(Schema.NonEmptyString),
});

const OldOrchestrationV2WorkflowRunHandles = Schema.Struct({
  runId: Schema.optional(TrimmedNonEmptyString),
  transcriptDir: Schema.optional(TrimmedNonEmptyString),
  scriptPath: Schema.optional(TrimmedNonEmptyString),
});

const OldOrchestrationV2SubagentWorkflow = Schema.Struct({
  name: Schema.optional(TrimmedNonEmptyString),
  runHandles: Schema.optional(OldOrchestrationV2WorkflowRunHandles),
  phases: Schema.Array(OldOrchestrationV2WorkflowPhase),
  agents: Schema.Array(OldOrchestrationV2WorkflowAgent),
  totalTokens: Schema.optional(NonNegativeInt),
  toolCalls: Schema.optional(NonNegativeInt),
  durationMs: Schema.optional(NonNegativeInt),
});

const OldOrchestrationV2ProviderGoalStatus = Schema.Literals([
  "active",
  "paused",
  "blocked",
  "usage_limited",
  "budget_limited",
  "complete",
]);

const OldOrchestrationV2ProviderGoal = Schema.Struct({
  objective: TrimmedNonEmptyString,
  status: OldOrchestrationV2ProviderGoalStatus,
  tokensUsed: Schema.optional(NonNegativeInt),
  tokenBudget: Schema.optional(Schema.NullOr(NonNegativeInt)),
  timeUsedSeconds: Schema.optional(NonNegativeInt),
  checks: Schema.optional(NonNegativeInt),
  lastCheck: Schema.optional(Schema.String),
});

const OldOrchestrationV2HistoricalMessage = Schema.Struct({
  role: Schema.Literals(["user", "assistant"]),
  text: Schema.String,
  runStatus: Schema.optional(Schema.String),
  threadId: ThreadId,
  runId: Schema.NullOr(RunId),
  itemId: TurnItemId,
  providerThreadId: Schema.NullOr(ProviderThreadId),
  status: Schema.String,
  kind: Schema.String,
});

const OldSubagentNotificationSource = Schema.Struct({
  kind: Schema.Literal("subagent"),
  childThreadId: Schema.optional(ThreadId),
});

const OldOrchestrationV2IdleCompaction = Schema.Literals(["beforeCacheExpires", "onReturn"]);

const OldOrchestrationV2PlanStep = Schema.Struct({
  id: TrimmedNonEmptyString,
  text: TrimmedNonEmptyString,
  status: Schema.Literals(["pending", "running", "completed"]),
  durationAnchorAt: Schema.optional(IsoDateTime),
  durationMs: Schema.optional(NonNegativeInt),
});

const OldOrchestrationV2CheckpointRollbackRequest = Schema.Struct({
  scopeId: CheckpointScopeId,
  checkpointId: CheckpointId,
  requestedAt: Schema.DateTimeUtc,
});

const OldOrchestrationV2TurnItemStatus = Schema.Literals([
  "idle",
  "pending",
  "running",
  "waiting",
  "completed",
  "failed",
  "cancelled",
  "interrupted",
]);

const OldOrchestrationV2FileChangeDetail = Schema.Struct({
  operation: TrimmedNonEmptyString,
  path: TrimmedNonEmptyString,
  oldPath: Schema.optional(TrimmedNonEmptyString),
  fileType: Schema.optional(TrimmedNonEmptyString),
  mimeType: Schema.optional(TrimmedNonEmptyString),
});

const OldOrchestrationV2ProviderFailureClass = Schema.Literals([
  "usage_limit",
  "provider_error",
  "transport_error",
  "permission_error",
  "validation_error",
  "unknown",
]);

const OldOrchestrationV2ProviderRetry = Schema.Struct({
  attempt: PositiveInt,
  maxAttempts: Schema.NullOr(PositiveInt),
  retryDelayMs: Schema.NullOr(NonNegativeInt),
});

const OldOrchestrationV2ProviderThreadDisposition = Schema.Literals(["reusable", "broken"]);

const OldOrchestrationV2UserMessageInputIntent = Schema.Literals([
  "turn_start",
  "queued_turn",
  "steer",
  "promoted_queued_to_steer",
]);

const OldOrchestrationV2FileSearchResult = Schema.Struct({
  fileName: TrimmedNonEmptyString,
  line: Schema.optional(PositiveInt),
  column: Schema.optional(PositiveInt),
  preview: Schema.optional(Schema.String),
});

const OldOrchestrationV2WebSearchResult = Schema.Struct({
  title: Schema.optional(Schema.String),
  url: Schema.optional(TrimmedNonEmptyString),
  snippet: Schema.optional(Schema.String),
});

const OldOrchestrationV2SecretRequestStatus = Schema.Literals([
  "pending",
  "saved",
  "declined",
  "cancelled",
]);

const OldOrchestrationV2LinkRequestStatus = Schema.Literals([
  "pending",
  "linked",
  "declined",
  "cancelled",
  "failed",
]);

const OldOrchestrationV2RawProviderEvent = Schema.Struct({
  id: RawEventId,
  driver: ProviderDriverKind,
  providerInstanceId: ProviderInstanceId,
  providerSessionId: ProviderSessionId,
  sequence: PositiveInt,
  direction: Schema.Literals(["incoming", "outgoing"]),
  messageKind: Schema.Literals(["request", "response", "notification", "error"]),
  method: Schema.NullOr(TrimmedNonEmptyString),
  jsonRpcId: Schema.NullOr(Schema.Union([Schema.String, Schema.Number])),
  payload: Schema.Unknown,
  observedAt: Schema.DateTimeUtc,
});

const OldOrchestrationV2EventBase = Schema.Struct({
  id: EventId,
  threadId: ThreadId,
  runId: Schema.optional(RunId),
  nodeId: Schema.optional(NodeId),
  driver: Schema.optional(ProviderDriverKind),
  providerInstanceId: Schema.optional(ProviderInstanceId),
  rawEventId: Schema.optional(RawEventId),
  occurredAt: Schema.DateTimeUtc,
});

const OldOrchestrationV2OlderSettledCount = Schema.Struct({
  projectId: ProjectId,
  count: NonNegativeInt,
});

const OldOrchestrationV2OlderSettledThreads = Schema.Struct({
  before: IsoDateTime,
  asOfSequence: NonNegativeInt,
  counts: Schema.Array(OldOrchestrationV2OlderSettledCount),
});

const OldOrchestrationV2SubscribeCommandOutputInput = Schema.Struct({
  threadId: ThreadId,
  itemId: TurnItemId,
});

const OldOrchestrationV2DispatchCommandResult = Schema.Struct({
  sequence: NonNegativeInt,
});

const OldOrchestrationV2GetThreadProjectionInput = Schema.Struct({
  threadId: ThreadId,
});

const OldOrchestrationV2GetThreadFamilyInput = Schema.Struct({
  threadId: ThreadId,
});

const OldOrchestrationV2GetWorktreeThreadIdsInput = Schema.Struct({
  worktreePath: TrimmedNonEmptyString,
});

const OldOrchestrationV2OlderSettledCursor = Schema.Struct({
  settledAt: IsoDateTime,
  threadId: Schema.optionalKey(ThreadId),
});

const OldOrchestrationV2WorktreeThreadIds = Schema.Struct({
  threadIds: Schema.Array(ThreadId),
});

const OldOrchestrationV2StopWorkflowInput = Schema.Struct({
  threadId: ThreadId,
  subagentId: NodeId,
});

const OldOrchestrationV2GetWorkflowScriptInput = Schema.Struct({
  threadId: ThreadId,
  scriptPath: TrimmedNonEmptyString,
});

const OldOrchestrationV2GetWorkflowScriptResult = Schema.Struct({
  scriptPath: TrimmedNonEmptyString,
  contents: Schema.String,
  truncated: Schema.Boolean,
});

const OldOrchestrationV2GetTurnItemInput = Schema.Struct({
  threadId: ThreadId,
  itemId: TurnItemId,
  revision: Schema.optional(Schema.String),
});

const OldOrchestrationV2ThreadFindMatch = Schema.Struct({
  entryId: TrimmedNonEmptyString,
  runId: Schema.NullOr(RunId),
  occurrence: NonNegativeInt,
});

const OldProviderReplayTranscriptHeader = Schema.Struct({
  type: Schema.Literal("transcript_start"),
  provider: TrimmedNonEmptyString,
  protocol: TrimmedNonEmptyString,
  version: TrimmedNonEmptyString,
  scenario: TrimmedNonEmptyString,
  metadata: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
});

const PAIRS = {
  OrchestrationV2ProviderRef: [OldOrchestrationV2ProviderRef, Lowered.OrchestrationV2ProviderRef],
  OrchestrationV2CheckpointScope: [
    OldOrchestrationV2CheckpointScope,
    Lowered.OrchestrationV2CheckpointScope,
  ],
  OrchestrationV2ProviderSessionDetached: [
    OldOrchestrationV2ProviderSessionDetached,
    Lowered.OrchestrationV2ProviderSessionDetached,
  ],
  OrchestrationV2RuntimeRequest: [
    OldOrchestrationV2RuntimeRequest,
    Lowered.OrchestrationV2RuntimeRequest,
  ],
  OrchestrationV2CheckpointFileSummary: [
    OldOrchestrationV2CheckpointFileSummary,
    Lowered.OrchestrationV2CheckpointFileSummary,
  ],
  OrchestrationV2Checkpoint: [OldOrchestrationV2Checkpoint, Lowered.OrchestrationV2Checkpoint],
  OrchestrationV2LinkOrigin: [OldOrchestrationV2LinkOrigin, Lowered.OrchestrationV2LinkOrigin],
  OrchestrationV2DelegatedFrom: [
    OldOrchestrationV2DelegatedFrom,
    Lowered.OrchestrationV2DelegatedFrom,
  ],
  OrchestrationV2AppThreadLineage: [
    OldOrchestrationV2AppThreadLineage,
    Lowered.OrchestrationV2AppThreadLineage,
  ],
  OrchestrationV2ContextSourcePoint: [
    OldOrchestrationV2ContextSourcePoint,
    Lowered.OrchestrationV2ContextSourcePoint,
  ],
  OrchestrationV2ProviderTurnTokenUsage: [
    OldOrchestrationV2ProviderTurnTokenUsage,
    Lowered.OrchestrationV2ProviderTurnTokenUsage,
  ],
  OrchestrationV2SessionCapabilities: [
    OldOrchestrationV2SessionCapabilities,
    Lowered.OrchestrationV2SessionCapabilities,
  ],
  OrchestrationV2ThreadCapabilities: [
    OldOrchestrationV2ThreadCapabilities,
    Lowered.OrchestrationV2ThreadCapabilities,
  ],
  OrchestrationV2StreamingCapabilities: [
    OldOrchestrationV2StreamingCapabilities,
    Lowered.OrchestrationV2StreamingCapabilities,
  ],
  OrchestrationV2ToolCapabilities: [
    OldOrchestrationV2ToolCapabilities,
    Lowered.OrchestrationV2ToolCapabilities,
  ],
  OrchestrationV2ApprovalCapabilities: [
    OldOrchestrationV2ApprovalCapabilities,
    Lowered.OrchestrationV2ApprovalCapabilities,
  ],
  OrchestrationV2PlanningCapabilities: [
    OldOrchestrationV2PlanningCapabilities,
    Lowered.OrchestrationV2PlanningCapabilities,
  ],
  OrchestrationV2SubagentCapabilities: [
    OldOrchestrationV2SubagentCapabilities,
    Lowered.OrchestrationV2SubagentCapabilities,
  ],
  OrchestrationV2ContextCapabilities: [
    OldOrchestrationV2ContextCapabilities,
    Lowered.OrchestrationV2ContextCapabilities,
  ],
  OrchestrationV2CheckpointCapabilities: [
    OldOrchestrationV2CheckpointCapabilities,
    Lowered.OrchestrationV2CheckpointCapabilities,
  ],
  OrchestrationV2RuntimePolicyCapabilities: [
    OldOrchestrationV2RuntimePolicyCapabilities,
    Lowered.OrchestrationV2RuntimePolicyCapabilities,
  ],
  OrchestrationV2IdentityCapabilities: [
    OldOrchestrationV2IdentityCapabilities,
    Lowered.OrchestrationV2IdentityCapabilities,
  ],
  OrchestrationV2LimitRecovery: [
    OldOrchestrationV2LimitRecovery,
    Lowered.OrchestrationV2LimitRecovery,
  ],
  OrchestrationV2DelegatedCompletionTaskDelivery: [
    OldOrchestrationV2DelegatedCompletionTaskDelivery,
    Lowered.OrchestrationV2DelegatedCompletionTaskDelivery,
  ],
  OrchestrationV2DelegatedCompletionDelivery: [
    OldOrchestrationV2DelegatedCompletionDelivery,
    Lowered.OrchestrationV2DelegatedCompletionDelivery,
  ],
  OrchestrationV2DelegatedCompletionCohort: [
    OldOrchestrationV2DelegatedCompletionCohort,
    Lowered.OrchestrationV2DelegatedCompletionCohort,
  ],
  OrchestrationV2WorkflowPhase: [
    OldOrchestrationV2WorkflowPhase,
    Lowered.OrchestrationV2WorkflowPhase,
  ],
  OrchestrationV2WorkflowAgent: [
    OldOrchestrationV2WorkflowAgent,
    Lowered.OrchestrationV2WorkflowAgent,
  ],
  OrchestrationV2WorkflowRunHandles: [
    OldOrchestrationV2WorkflowRunHandles,
    Lowered.OrchestrationV2WorkflowRunHandles,
  ],
  OrchestrationV2SubagentWorkflow: [
    OldOrchestrationV2SubagentWorkflow,
    Lowered.OrchestrationV2SubagentWorkflow,
  ],
  OrchestrationV2ProviderGoal: [
    OldOrchestrationV2ProviderGoal,
    Lowered.OrchestrationV2ProviderGoal,
  ],
  OrchestrationV2HistoricalMessage: [
    OldOrchestrationV2HistoricalMessage,
    Lowered.OrchestrationV2HistoricalMessage,
  ],
  SubagentNotificationSource: [OldSubagentNotificationSource, Lowered.SubagentNotificationSource],
  OrchestrationV2PlanStep: [OldOrchestrationV2PlanStep, Lowered.OrchestrationV2PlanStep],
  OrchestrationV2CheckpointRollbackRequest: [
    OldOrchestrationV2CheckpointRollbackRequest,
    Lowered.OrchestrationV2CheckpointRollbackRequest,
  ],
  OrchestrationV2FileChangeDetail: [
    OldOrchestrationV2FileChangeDetail,
    Lowered.OrchestrationV2FileChangeDetail,
  ],
  OrchestrationV2ProviderRetry: [
    OldOrchestrationV2ProviderRetry,
    Lowered.OrchestrationV2ProviderRetry,
  ],
  OrchestrationV2FileSearchResult: [
    OldOrchestrationV2FileSearchResult,
    Lowered.OrchestrationV2FileSearchResult,
  ],
  OrchestrationV2WebSearchResult: [
    OldOrchestrationV2WebSearchResult,
    Lowered.OrchestrationV2WebSearchResult,
  ],
  OrchestrationV2RawProviderEvent: [
    OldOrchestrationV2RawProviderEvent,
    Lowered.OrchestrationV2RawProviderEvent,
  ],
  OrchestrationV2EventBase: [OldOrchestrationV2EventBase, Lowered.OrchestrationV2EventBase],
  OrchestrationV2OlderSettledCount: [
    OldOrchestrationV2OlderSettledCount,
    Lowered.OrchestrationV2OlderSettledCount,
  ],
  OrchestrationV2OlderSettledThreads: [
    OldOrchestrationV2OlderSettledThreads,
    Lowered.OrchestrationV2OlderSettledThreads,
  ],
  OrchestrationV2SubscribeCommandOutputInput: [
    OldOrchestrationV2SubscribeCommandOutputInput,
    Lowered.OrchestrationV2SubscribeCommandOutputInput,
  ],
  OrchestrationV2DispatchCommandResult: [
    OldOrchestrationV2DispatchCommandResult,
    Lowered.OrchestrationV2DispatchCommandResult,
  ],
  OrchestrationV2GetThreadProjectionInput: [
    OldOrchestrationV2GetThreadProjectionInput,
    Lowered.OrchestrationV2GetThreadProjectionInput,
  ],
  OrchestrationV2GetThreadFamilyInput: [
    OldOrchestrationV2GetThreadFamilyInput,
    Lowered.OrchestrationV2GetThreadFamilyInput,
  ],
  OrchestrationV2GetWorktreeThreadIdsInput: [
    OldOrchestrationV2GetWorktreeThreadIdsInput,
    Lowered.OrchestrationV2GetWorktreeThreadIdsInput,
  ],
  OrchestrationV2OlderSettledCursor: [
    OldOrchestrationV2OlderSettledCursor,
    Lowered.OrchestrationV2OlderSettledCursor,
  ],
  OrchestrationV2WorktreeThreadIds: [
    OldOrchestrationV2WorktreeThreadIds,
    Lowered.OrchestrationV2WorktreeThreadIds,
  ],
  OrchestrationV2StopWorkflowInput: [
    OldOrchestrationV2StopWorkflowInput,
    Lowered.OrchestrationV2StopWorkflowInput,
  ],
  OrchestrationV2GetWorkflowScriptInput: [
    OldOrchestrationV2GetWorkflowScriptInput,
    Lowered.OrchestrationV2GetWorkflowScriptInput,
  ],
  OrchestrationV2GetWorkflowScriptResult: [
    OldOrchestrationV2GetWorkflowScriptResult,
    Lowered.OrchestrationV2GetWorkflowScriptResult,
  ],
  OrchestrationV2GetTurnItemInput: [
    OldOrchestrationV2GetTurnItemInput,
    Lowered.OrchestrationV2GetTurnItemInput,
  ],
  OrchestrationV2ThreadFindMatch: [
    OldOrchestrationV2ThreadFindMatch,
    Lowered.OrchestrationV2ThreadFindMatch,
  ],
  ProviderReplayTranscriptHeader: [
    OldProviderReplayTranscriptHeader,
    Lowered.ProviderReplayTranscriptHeader,
  ],
} as const;

// The literal schemas the lowered module declares beside its wire types.
const LITERALS = {
  OrchestrationV2Actor: [OldOrchestrationV2Actor, Lowered.OrchestrationV2Actor],
  OrchestrationV2CreationSource: [
    OldOrchestrationV2CreationSource,
    Lowered.OrchestrationV2CreationSource,
  ],
  OrchestrationV2ThreadHistoryOrigin: [
    OldOrchestrationV2ThreadHistoryOrigin,
    Lowered.OrchestrationV2ThreadHistoryOrigin,
  ],
  OrchestrationV2ContextTransferType: [
    OldOrchestrationV2ContextTransferType,
    Lowered.OrchestrationV2ContextTransferType,
  ],
  OrchestrationV2RunStatus: [OldOrchestrationV2RunStatus, Lowered.OrchestrationV2RunStatus],
  OrchestrationV2IdleCompaction: [
    OldOrchestrationV2IdleCompaction,
    Lowered.OrchestrationV2IdleCompaction,
  ],
  OrchestrationV2TurnItemStatus: [
    OldOrchestrationV2TurnItemStatus,
    Lowered.OrchestrationV2TurnItemStatus,
  ],
  OrchestrationV2ProviderFailureClass: [
    OldOrchestrationV2ProviderFailureClass,
    Lowered.OrchestrationV2ProviderFailureClass,
  ],
  OrchestrationV2ProviderThreadDisposition: [
    OldOrchestrationV2ProviderThreadDisposition,
    Lowered.OrchestrationV2ProviderThreadDisposition,
  ],
  OrchestrationV2UserMessageInputIntent: [
    OldOrchestrationV2UserMessageInputIntent,
    Lowered.OrchestrationV2UserMessageInputIntent,
  ],
  OrchestrationV2SecretRequestStatus: [
    OldOrchestrationV2SecretRequestStatus,
    Lowered.OrchestrationV2SecretRequestStatus,
  ],
  OrchestrationV2LinkRequestStatus: [
    OldOrchestrationV2LinkRequestStatus,
    Lowered.OrchestrationV2LinkRequestStatus,
  ],
} as const;

const ALL: Record<string, readonly [Schema.Top, Schema.Top]> = { ...PAIRS, ...LITERALS };

const codec = (schema: Schema.Top) => {
  const json = Schema.toCodecJson(schema) as never;
  return { encode: Schema.encodeUnknownSync(json), decode: Schema.decodeUnknownSync(json) };
};

const CODECS = new Map(
  Object.entries(ALL).map(([name, [old, lowered]]) => [
    name,
    { old: codec(old), lowered: codec(lowered) },
  ]),
);

for (const [name, [old]] of Object.entries(ALL)) {
  const codecs = CODECS.get(name)!;
  it.prop(
    `${name}: the lowered schema writes and reads the bytes the hand-written one did`,
    [old as Schema.Schema<unknown>],
    ([value]) => {
      const wire = JSON.stringify(codecs.old.encode(value));
      assert.strictEqual(JSON.stringify(codecs.lowered.encode(value)), wire);
      const read = codecs.lowered.decode(JSON.parse(wire));
      assert.deepStrictEqual(read, codecs.old.decode(JSON.parse(wire)));
      assert.strictEqual(JSON.stringify(codecs.old.encode(read)), wire);
    },
    { arbitrary: { seed: 20261201, runs: 250 } },
  );
}

it.each(Object.entries(ALL))(
  "%s: the lowered schema has the shape the hand-written one had",
  (_name, [old, lowered]) => {
    assert.deepStrictEqual(Schema.toJsonSchemaDocument(lowered), Schema.toJsonSchemaDocument(old));
  },
);

it("the package exports the lowered schemas under their old names", () => {
  const exported: Record<string, unknown> = Contracts;
  const lowered: Record<string, unknown> = Lowered;
  // Two of the moved schemas were private to orchestrationV2.ts and stay unexported.
  const shared = Object.keys(PAIRS).filter((name) => Object.hasOwn(exported, name));
  assert.strictEqual(shared.length >= Object.keys(PAIRS).length - 2, true);
  for (const name of [...shared, "OrchestrationV2NativeRefStrength", "OrchestrationV2RunStatus"]) {
    assert.strictEqual(exported[name], lowered[name], name);
  }
  assert.strictEqual(
    Contracts.OrchestrationV2RuntimeRequest,
    Lowered.OrchestrationV2RuntimeRequest,
  );
});

// That orchestrationV2Objects.onto.vibe is exactly what its source lowers to is
// checked from disk by packages/onto/src/compiler/Pinned.test.vibe.
it("the lowered module describes the wire types it declares", () => {
  assert.deepStrictEqual(
    Lowered.ontology.wires?.map((wire) => wire.name),
    Object.keys(PAIRS),
  );
});
