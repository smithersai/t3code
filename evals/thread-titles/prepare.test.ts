import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import { threadTitleEvaluationCases } from "./cases.ts";
import { prepareTitles } from "./prepare.ts";

it.effect("checks the entire title baseline before generating the first case", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const dir = yield* fs.makeTempDirectoryScoped();
    const path = `${dir}/baseline.json`;
    const rows = threadTitleEvaluationCases.map(({ id }) => ({
      id,
      title: `previous ${id}`,
      latencyMs: 10,
      linkedContextDigest: "fixture",
    }));
    yield* fs.writeFileString(path, JSON.stringify(rows.slice(0, -1)));
    const partial = yield* Effect.exit(prepareTitles(dir, path));
    assert.equal(partial._tag, "Failure");
    if (partial._tag === "Failure") assert.include(String(partial.cause), rows.at(-1)!.id);
    yield* fs.writeFileString(path, JSON.stringify(rows.toReversed()));
    const prepared = yield* prepareTitles(dir, path);
    assert.deepEqual(
      prepared.map(({ previous }) => previous?.id),
      rows.map(({ id }) => id),
    );
  }).pipe(Effect.provide(NodeServices.layer)),
);

it.effect("prepares the title output directory even without a baseline", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const dir = yield* fs.makeTempDirectoryScoped();
    const out = `${dir}/results`;
    const prepared = yield* prepareTitles(out, undefined);
    assert.isTrue(yield* fs.exists(out));
    assert.isTrue(prepared.every(({ previous }) => previous === undefined));
    const file = `${dir}/file`;
    yield* fs.writeFileString(file, "");
    const blocked = yield* Effect.exit(prepareTitles(file, undefined));
    assert.equal(blocked._tag, "Failure");
  }).pipe(Effect.provide(NodeServices.layer)),
);
