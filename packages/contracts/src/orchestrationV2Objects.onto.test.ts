// Wire compatibility of the schemas lowered from orchestrationV2Objects.onto.
// `Old*` below are the hand-written schemas as they were before the move,
// kept here only as the oracle: for generated values, the lowered schema must
// write the same bytes and read them back to the same value.
import { assert, it } from "@effect/vitest";
import { lower } from "@t3tools/onto";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import {
  CheckpointId,
  CheckpointRef,
  CheckpointScopeId,
  NodeId,
  NonNegativeInt,
  PositiveInt,
  ProviderSessionId,
  ProviderThreadId,
  ProviderTurnId,
  RunId,
  RuntimeRequestId,
  ThreadId,
  TrimmedNonEmptyString,
} from "./baseSchemas.vibe";
import * as Contracts from "./index.ts";
import source from "./orchestrationV2Objects.onto?raw";
import * as Lowered from "./orchestrationV2Objects.onto.vibe";
import loweredSource from "./orchestrationV2Objects.onto.vibe?raw";
import { ProviderDriverKind } from "./providerInstance.vibe";
import {
  ProviderApprovalDecision,
  ProviderRequestKind,
  ProviderUserInputAnswers,
} from "./providerPolicy.vibe";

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
} as const;

const bytes = (schema: Schema.Top, value: unknown): string =>
  JSON.stringify(Schema.encodeUnknownSync(Schema.toCodecJson(schema) as never)(value));

for (const [name, [old, lowered]] of Object.entries(PAIRS)) {
  it.prop(
    `${name}: the lowered schema writes and reads the bytes the hand-written one did`,
    [old as Schema.Schema<unknown>],
    ([value]) => {
      const wire = bytes(old, value);
      assert.strictEqual(bytes(lowered, value), wire);
      const read = Schema.decodeUnknownSync(Schema.toCodecJson(lowered) as never)(JSON.parse(wire));
      assert.deepStrictEqual(
        read,
        Schema.decodeUnknownSync(Schema.toCodecJson(old) as never)(JSON.parse(wire)),
      );
      assert.strictEqual(bytes(old, read), wire);
    },
    { arbitrary: { seed: 20261201, runs: 250 } },
  );

  it(`${name}: the lowered schema has the shape the hand-written one had`, () => {
    assert.deepStrictEqual(
      Schema.toJsonSchemaDocument(lowered),
      Schema.toJsonSchemaDocument(old),
    );
  });
}

it("the package exports the lowered schemas under their old names", () => {
  for (const name of Object.keys(PAIRS) as ReadonlyArray<keyof typeof PAIRS>) {
    assert.strictEqual(Contracts[name], Lowered[name]);
  }
  assert.strictEqual(
    Contracts.OrchestrationV2NativeRefStrength,
    Lowered.OrchestrationV2NativeRefStrength,
  );
});

it.effect("orchestrationV2Objects.onto.vibe is exactly what its source lowers to", () =>
  Effect.gen(function* () {
    const lowered = yield* lower(source, { runtime: "./ontoRuntime.ts" });
    assert.strictEqual(lowered.code, loweredSource);
    assert.deepStrictEqual(
      Lowered.ontology.wires?.map((wire) => wire.name),
      Object.keys(PAIRS),
    );
  }),
);
