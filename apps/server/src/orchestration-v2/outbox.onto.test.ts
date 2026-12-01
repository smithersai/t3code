import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it, layer } from "@effect/vitest";
import { CheckpointScopeId, CommandId, RunId, ThreadId } from "@t3tools/contracts";
import { lower } from "@t3tools/onto";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

import * as SqlitePersistence from "../persistence/Sqlite.vibe";
import * as EffectOutbox from "./EffectOutbox.vibe";
import * as Outbox from "./outbox.onto.vibe";

const encodeRequestJson = Schema.encodeEffect(
  Schema.fromJsonString(EffectOutbox.OrchestrationEffectRequestV2),
);

it.effect("outbox.onto.vibe is exactly what outbox.onto lowers to", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const source = yield* fs.readFileString(`${import.meta.dirname}/outbox.onto`);
    const lowered = yield* lower(source);
    assert.strictEqual(
      lowered.code,
      yield* fs.readFileString(`${import.meta.dirname}/outbox.onto.vibe`),
    );
  }).pipe(Effect.provide(NodeServices.layer)),
);

it("the outbox's status schema is the lifecycle's states", () => {
  assert.deepStrictEqual(
    EffectOutbox.OrchestrationEffectStatusV2.literals,
    Outbox.OrchestrationEffectStatusStates,
  );
});

const Thread = Schema.Literals(["thread-a", "thread-b"]);
const EffectType = Schema.Literals([
  "checkpoint.capture",
  "provider-turn.start",
  "provider-runtime.continue",
]);
const Pick = Schema.Literals([0, 1, 2, 3, 4, 5]);
const Operation = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("enqueue"), thread: Thread, type: EffectType }),
  Schema.Struct({ kind: Schema.Literal("claim") }),
  Schema.Struct({
    kind: Schema.Literals(["succeed", "retry", "fail"]),
    pick: Pick,
    ownLease: Schema.Boolean,
  }),
  Schema.Struct({ kind: Schema.Literal("cancel"), thread: Thread, type: EffectType }),
  Schema.Struct({ kind: Schema.Literal("reconcile") }),
]);
type Operation = typeof Operation.Type;

/** The lifecycle actions an outbox operation performs. */
const actionsOf = (operation: Operation): ReadonlyArray<Outbox.OrchestrationEffectStatusAction> => {
  switch (operation.kind) {
    case "enqueue":
      return ["EnqueueEffect"];
    case "claim":
      return ["ClaimEffect"];
    case "succeed":
      return ["SucceedEffect"];
    case "retry":
      return ["RetryEffect"];
    case "fail":
      return ["FailEffect"];
    case "cancel":
      return ["CancelUnsettledEffects"];
    case "reconcile":
      return ["RequeueAfterProcessLoss", "CancelAfterProcessLoss"];
  }
};

const requestOf = (
  type: Schema.Schema.Type<typeof EffectType>,
  index: number,
): EffectOutbox.OrchestrationEffectRequestV2 => {
  const runId = RunId.make(`run-${index}`);
  switch (type) {
    case "checkpoint.capture":
      return { type, runId, scopeId: CheckpointScopeId.make(`scope-${index}`) };
    case "provider-turn.start":
      return { type, runId };
    case "provider-runtime.continue":
      return { type, sourceRunId: runId };
  }
};

const WORKER = "worker-1";

const statuses = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ readonly effect_id: string; readonly status: string }>`
    SELECT effect_id, status FROM orchestration_v2_effect_outbox ORDER BY rowid
  `;
  return new Map(
    rows.map((row) => [row.effect_id, row.status as Outbox.OrchestrationEffectStatus]),
  );
});

const perform = (operation: Operation, ids: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const outbox = yield* EffectOutbox.EffectOutboxV2;
    switch (operation.kind) {
      case "enqueue": {
        const id = `effect-${ids.length}`;
        yield* outbox.enqueue([
          {
            id,
            commandId: CommandId.make(`command-${ids.length}`),
            threadId: ThreadId.make(operation.thread),
            request: requestOf(operation.type, ids.length),
          },
        ]);
        return;
      }
      case "claim":
        yield* outbox
          .claimNext({ workerId: WORKER, leaseDurationMs: 60_000 })
          .pipe(Effect.map(Option.isSome));
        return;
      case "succeed":
      case "retry":
      case "fail": {
        const effectId = ids[operation.pick % Math.max(1, ids.length)] ?? "missing";
        const workerId = operation.ownLease ? WORKER : "worker-2";
        if (operation.kind === "succeed") yield* outbox.succeed({ effectId, workerId });
        else if (operation.kind === "retry")
          yield* outbox.retry({ effectId, workerId, error: "retry", delayMs: 0 });
        else yield* outbox.fail({ effectId, workerId, error: "failed" });
        return;
      }
      case "cancel":
        yield* outbox.cancelUnsettled({
          threadId: ThreadId.make(operation.thread),
          effectTypes: [operation.type],
          reason: "stopped",
        });
        return;
      case "reconcile":
        yield* outbox.reconcileAfterProcessLoss;
        return;
    }
  });

// Every status change the SQL outbox makes, under any sequence of operations,
// is a move the OrchestrationEffectStatus lifecycle declares for that operation.
layer(Layer.fresh(EffectOutbox.layer.pipe(Layer.provideMerge(SqlitePersistence.layerMemory))))(
  (it) => {
    it.effect.prop(
      "the SQL outbox only makes the status moves outbox.onto declares",
      { operations: Schema.Array(Operation).check(Schema.isMinLength(10), Schema.isMaxLength(30)) },
      ({ operations }) =>
        Effect.gen(function* () {
          const sql = yield* SqlClient.SqlClient;
          yield* sql`DELETE FROM orchestration_v2_effect_outbox`;
          const ids: Array<string> = [];
          for (const operation of operations) {
            const before = yield* statuses;
            yield* perform(operation, ids);
            const after = yield* statuses;
            for (const [id, to] of after) {
              if (!ids.includes(id)) ids.push(id);
              const from = before.get(id) ?? "new";
              if (from === to) continue;
              const moves = Outbox.OrchestrationEffectStatusMoves(from);
              const declared = actionsOf(operation).some((action) =>
                (moves[action] ?? []).includes(to),
              );
              assert.isTrue(
                declared,
                `${operation.kind} moved ${id} from ${from} to ${to}, which outbox.onto does not declare`,
              );
            }
            assert.strictEqual(after.size >= before.size, true);
          }
        }),
      { arbitrary: { seed: 20261201, runs: 200 } },
    );
  },
);

// Whatever is enqueued, the lowered insert stores the row the hand-written one
// did: the request encoded by its schema, its type beside it, pending, no attempts.
layer(Layer.fresh(EffectOutbox.layer.pipe(Layer.provideMerge(SqlitePersistence.layerMemory))))(
  (it) => {
    it.effect.prop(
      "an enqueued entry is stored as the outbox storage declares",
      {
        type: EffectType,
        thread: Thread,
        index: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 99 })),
      },
      ({ type, thread, index }) =>
        Effect.gen(function* () {
          const sql = yield* SqlClient.SqlClient;
          const outbox = yield* EffectOutbox.EffectOutboxV2;
          yield* sql`DELETE FROM orchestration_v2_effect_outbox`;
          const request = requestOf(type, index);
          yield* outbox.enqueue([
            {
              id: "effect-stored",
              commandId: CommandId.make("command-stored"),
              threadId: ThreadId.make(thread),
              request,
            },
          ]);
          const rows = yield* sql<{
            readonly effect_type: string;
            readonly payload_json: string;
            readonly status: string;
            readonly attempt_count: number;
            readonly lease_owner: string | null;
          }>`SELECT effect_type, payload_json, status, attempt_count, lease_owner FROM orchestration_v2_effect_outbox`;
          assert.deepStrictEqual(rows, [
            {
              effect_type: request.type,
              payload_json: yield* encodeRequestJson(request),
              status: "pending",
              attempt_count: 0,
              lease_owner: null,
            },
          ]);
        }),
      { arbitrary: { seed: 20261201, runs: 200 } },
    );
  },
);
