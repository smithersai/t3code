import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { lower } from "@t3tools/onto";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as SqlClient from "effect/sql/SqlClient";

import { runMigrations } from "./Migrations.vibe";
import * as Persistence from "./persistence.onto.vibe";

interface DeclaredTable {
  readonly table: string;
  readonly columns: ReadonlyArray<{
    readonly column: string;
    readonly type: string;
    readonly nullable: boolean;
    readonly primaryKey: boolean;
  }>;
  readonly primaryKey: ReadonlyArray<string>;
  readonly indexes: ReadonlyArray<{
    readonly name: string;
    readonly unique: boolean;
    readonly columns: ReadonlyArray<string>;
  }>;
  readonly unique: ReadonlyArray<ReadonlyArray<string>>;
  readonly withoutRowid: boolean;
}

const declaredTables: ReadonlyArray<DeclaredTable> = Object.entries(Persistence)
  .filter(([name]) => name.endsWith("Table"))
  .map(([, table]) => table as DeclaredTable);

interface ColumnInfo {
  readonly name: string;
  readonly type: string;
  readonly notnull: number;
  readonly pk: number;
}
interface IndexInfo {
  readonly name: string;
  readonly unique: number;
  readonly origin: string;
}

/** The shape the migrations built, in the declaration's terms. */
const builtShape = (table: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const columns = yield* sql.unsafe<ColumnInfo>(`PRAGMA table_info(${table})`);
    const indexes = yield* sql.unsafe<IndexInfo>(`PRAGMA index_list(${table})`);
    const created: Array<{ name: string; unique: boolean; columns: ReadonlyArray<string> }> = [];
    const unique: Array<ReadonlyArray<string>> = [];
    for (const index of indexes.filter((candidate) => candidate.origin === "u")) {
      const parts = yield* sql.unsafe<{ readonly name: string }>(
        `PRAGMA index_info(${index.name})`,
      );
      unique.push(parts.map((part) => part.name));
    }
    for (const index of indexes.filter((candidate) => candidate.origin === "c")) {
      const parts = yield* sql.unsafe<{ readonly name: string }>(
        `PRAGMA index_info(${index.name})`,
      );
      created.push({
        name: index.name,
        unique: index.unique === 1,
        columns: parts.map((part) => part.name),
      });
    }
    const [master] = yield* sql<{ readonly sql: string }>`
      SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ${table}
    `;
    return {
      // SQLite lets a non-INTEGER primary key column of a rowid table hold NULL
      // unless it says NOT NULL, so a key column's nullability is the key's, not the column's.
      columns: columns
        .map((column) => ({
          column: column.name,
          type: column.type,
          nullable: column.pk === 0 && column.notnull === 0,
          primaryKey: column.pk > 0,
        }))
        .toSorted((a, b) => a.column.localeCompare(b.column)),
      primaryKey: columns
        .filter((column) => column.pk > 0)
        .toSorted((a, b) => a.pk - b.pk)
        .map((column) => column.name),
      indexes: created.toSorted((a, b) => a.name.localeCompare(b.name)),
      unique: unique.toSorted((a, b) => a.join().localeCompare(b.join())),
      withoutRowid: /WITHOUT\s+ROWID\s*$/i.test(master?.sql ?? ""),
    };
  });

it.effect("persistence.onto.vibe is exactly what persistence.onto lowers to", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const source = yield* fs.readFileString(`${import.meta.dirname}/persistence.onto`);
    const lowered = yield* lower(source);
    assert.strictEqual(
      lowered.code,
      yield* fs.readFileString(`${import.meta.dirname}/persistence.onto.vibe`),
    );
  }).pipe(Effect.provide(NodeServices.layer)),
);

it.effect("every declared storage is the table the migrations build", () =>
  Effect.gen(function* () {
    yield* runMigrations();
    assert.isAbove(declaredTables.length, 0);
    for (const declared of declaredTables) {
      const built = yield* builtShape(declared.table);
      assert.deepStrictEqual(
        {
          columns: declared.columns
            .map(({ column, type, nullable, primaryKey }) => ({
              column,
              type,
              nullable,
              primaryKey,
            }))
            .toSorted((a, b) => a.column.localeCompare(b.column)),
          primaryKey: declared.primaryKey,
          indexes: declared.indexes
            .map(({ name, unique, columns }) => ({ name, unique, columns }))
            .toSorted((a, b) => a.name.localeCompare(b.name)),
          unique: [...declared.unique].toSorted((a, b) => a.join().localeCompare(b.join())),
          withoutRowid: declared.withoutRowid,
        },
        built,
        `storage of ${declared.table} differs from what the migrations build`,
      );
    }
  }).pipe(Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" }))),
);

it.effect("a receipt written through the lowered SQL reads back unchanged", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* runMigrations();
    const receipt = {
      commandId: "command-1",
      aggregateKind: "thread",
      aggregateId: "thread-1",
      commandType: "thread.create",
      acceptedAt: "2026-12-01T00:00:00.000Z",
      resultSequence: 3,
      status: "rejected",
      error: "no",
    } as const;
    assert.strictEqual(
      (yield* Persistence.insertOrchestrationCommandReceiptIfAbsent(sql, receipt)).length,
      1,
    );
    assert.strictEqual(
      (yield* Persistence.insertOrchestrationCommandReceiptIfAbsent(sql, receipt)).length,
      0,
    );
    yield* Persistence.upsertOrchestrationCommandReceipt(sql, {
      ...receipt,
      status: "accepted",
      error: null,
    });
    assert.deepStrictEqual(
      yield* Persistence.findOrchestrationCommandReceipt(sql, { commandId: "command-1" }),
      [{ ...receipt, status: "accepted", error: null }],
    );
    yield* Persistence.deleteOrchestrationCommandReceipt(sql, { commandId: "command-1" });
    assert.deepStrictEqual(
      yield* Persistence.findOrchestrationCommandReceipt(sql, { commandId: "command-1" }),
      [],
    );
  }).pipe(Effect.provide(NodeSqliteClient.layer({ filename: ":memory:" }))),
);
