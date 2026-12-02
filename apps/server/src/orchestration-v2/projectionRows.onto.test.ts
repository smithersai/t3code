import { assert, it, layer } from "@effect/vitest";
import { OrchestrationV2ConversationMessageJson } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

import * as SqlitePersistence from "../persistence/Sqlite.vibe";
import * as Projections from "./projections.onto.vibe";

const decodeMessage = Schema.decodeUnknownEffect(OrchestrationV2ConversationMessageJson);
const encodeMessage = Schema.encodeEffect(OrchestrationV2ConversationMessageJson);
const encodeMessages = Schema.encodeEffect(Schema.Array(OrchestrationV2ConversationMessageJson));

it("the projection rows handle exactly the event types the thread projection folds", () => {
  assert.deepStrictEqual(
    [...Projections.ProjectionRowsEvents].toSorted(),
    [...Projections.ThreadProjectionEvents].toSorted(),
  );
});

const iso = (seconds: number) => new Date(Date.UTC(2026, 11, 1, 0, 0, seconds)).toISOString();

// For any message, the lowered upsert stores it whole in payload_json and its
// columns hold the payload's fields: streaming as 0 or 1, times as ISO text,
// absent run and node as NULL. Reading it back gives the same message.
layer(Layer.fresh(SqlitePersistence.layerMemory))((it) => {
  it.effect.prop(
    "a projected message written through projections.onto's SQL reads back unchanged",
    {
      role: Schema.Literals(["user", "assistant", "system"]),
      streaming: Schema.Boolean,
      withRun: Schema.Boolean,
      text: Schema.String,
      created: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 59 })),
      rewrites: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 3 })),
    },
    ({ role, streaming, withRun, text, created, rewrites }) =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* sql`DELETE FROM orchestration_v2_projection_messages`;
        const first = yield* decodeMessage({
          id: "message-1",
          threadId: "thread-1",
          runId: withRun ? "run-1" : null,
          nodeId: withRun ? "node-1" : null,
          role,
          text,
          attachments: [],
          streaming,
          createdBy: "user",
          creationSource: "web",
          createdAt: iso(created),
          updatedAt: iso(created),
        });
        // Each rewrite appends a dot and flips streaming; the last one written is what is stored.
        const rewritten = (rewrite: number) => ({
          ...first,
          text: `${first.text}${".".repeat(rewrite)}`,
          streaming: rewrite % 2 === 0 ? first.streaming : !first.streaming,
        });
        for (let rewrite = 0; rewrite < rewrites; rewrite += 1) {
          yield* Projections.upsertProjectedMessage(sql, rewritten(rewrite));
        }
        const stored = rewritten(rewrites - 1);
        const rows = yield* sql<{
          readonly thread_id: string;
          readonly run_id: string | null;
          readonly node_id: string | null;
          readonly role: string;
          readonly streaming: number;
          readonly created_at: string;
        }>`SELECT thread_id, run_id, node_id, role, streaming, created_at FROM orchestration_v2_projection_messages`;
        assert.deepStrictEqual(rows, [
          {
            thread_id: "thread-1",
            run_id: withRun ? "run-1" : null,
            node_id: withRun ? "node-1" : null,
            role,
            streaming: stored.streaming ? 1 : 0,
            created_at: iso(created),
          },
        ]);
        const found = yield* Projections.findProjectedMessage(sql, { id: stored.id });
        assert.deepStrictEqual(yield* encodeMessages(found), [yield* encodeMessage(stored)]);
      }),
    { arbitrary: { seed: 20261201, runs: 200 } },
  );
});
