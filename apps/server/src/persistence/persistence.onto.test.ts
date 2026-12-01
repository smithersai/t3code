import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { lower } from "@t3tools/onto";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as SqlClient from "effect/sql/SqlClient";

import * as Outbox from "../orchestration-v2/outbox.onto.vibe";
import * as Projections from "../orchestration-v2/projections.onto.vibe";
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
    readonly where?: string;
  }>;
  readonly unique: ReadonlyArray<ReadonlyArray<string>>;
  readonly withoutRowid: boolean;
}

const declaredTables: ReadonlyArray<DeclaredTable> = [
  ...Object.entries(Persistence),
  ...Object.entries(Projections),
  ...Object.entries(Outbox),
]
  .filter(([name]) => name.endsWith("Table"))
  .map(([, table]) => table as DeclaredTable);

/**
 * Tables no storage declares, and why: the migrations' own bookkeeping, and the
 * FTS5 message search index, which SQLite builds and its triggers fill.
 */
const UNDECLARED: Readonly<Record<string, string>> = {
  effect_sql_migrations: "the migrator's ledger",
  sqlite_sequence: "SQLite's AUTOINCREMENT counters",
  orchestration_v2_message_search: "FTS5 virtual table",
  orchestration_v2_message_search_config: "FTS5 shadow table",
  orchestration_v2_message_search_data: "FTS5 shadow table",
  orchestration_v2_message_search_docsize: "FTS5 shadow table",
  orchestration_v2_message_search_idx: "FTS5 shadow table",
};

/** One SQL fragment in a canonical spacing, so DDL and declarations compare. */
const canonical = (text: string) =>
  text
    .replace(/\s+/g, " ")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .replace(/\s+(asc|desc)$/i, (order) => order.toUpperCase())
    .trim();

/** Splits at commas outside parentheses and quotes. */
const topLevel = (text: string) => {
  const parts: Array<string> = [];
  let depth = 0;
  let quote = "";
  let current = "";
  for (const character of text) {
    if (quote !== "") {
      if (character === quote) quote = "";
    } else if (character === "'" || character === '"') quote = character;
    else if (character === "(") depth += 1;
    else if (character === ")") depth -= 1;
    else if (character === "," && depth === 0) {
      parts.push(current);
      current = "";
      continue;
    }
    current += character;
  }
  return [...parts, current].map(canonical).filter((part) => part !== "");
};

/** The terms and WHERE of `CREATE [UNIQUE] INDEX name ON table (terms) [WHERE condition]`. */
const indexDefinition = (ddl: string) => {
  const open = ddl.indexOf("(", ddl.search(/\sON\s/i));
  let depth = 0;
  let close = open;
  for (; close < ddl.length; close += 1) {
    if (ddl[close] === "(") depth += 1;
    if (ddl[close] === ")" && --depth === 0) break;
  }
  const rest = ddl.slice(close + 1).trim();
  const where = /^WHERE\s/i.test(rest) ? canonical(rest.slice(5)) : undefined;
  return {
    columns: topLevel(ddl.slice(open + 1, close)),
    ...(where === undefined ? {} : { where }),
  };
};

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
    const created: Array<{
      name: string;
      unique: boolean;
      columns: ReadonlyArray<string>;
      where?: string;
    }> = [];
    const unique: Array<ReadonlyArray<string>> = [];
    for (const index of indexes.filter((candidate) => candidate.origin === "u")) {
      const parts = yield* sql.unsafe<{ readonly name: string }>(
        `PRAGMA index_info(${index.name})`,
      );
      unique.push(parts.map((part) => part.name));
    }
    for (const index of indexes.filter((candidate) => candidate.origin === "c")) {
      const [definition] = yield* sql<{ readonly sql: string }>`
        SELECT sql FROM sqlite_master WHERE type = 'index' AND name = ${index.name}
      `;
      created.push({
        name: index.name,
        unique: index.unique === 1,
        ...indexDefinition(definition?.sql ?? ""),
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
          primaryKey: [...declared.primaryKey],
          indexes: declared.indexes
            .map(({ name, unique, columns, where }) => ({
              name,
              unique,
              columns: columns.map(canonical),
              ...(where === undefined ? {} : { where: canonical(where) }),
            }))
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

it.effect("every table the migrations build is declared, or listed with the reason it is not", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* runMigrations();
    const built = yield* sql<{ readonly name: string }>`
      SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name
    `;
    const declared = new Set(declaredTables.map((table) => table.table));
    assert.strictEqual(declared.size, declaredTables.length, "a table is declared twice");
    assert.deepStrictEqual(
      built.map((table) => table.name).filter((name) => !declared.has(name)),
      Object.keys(UNDECLARED).toSorted(),
    );
    assert.deepStrictEqual(
      [...declared].filter((name) => !built.some((table) => table.name === name)),
      [],
    );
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
