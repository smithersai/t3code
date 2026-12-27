import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schema from "effect/Schema";

import { threadTitleEvaluationCases } from "./cases.ts";

const Results = Schema.fromJsonString(
  Schema.Array(
    Schema.Struct({
      id: Schema.String,
      title: Schema.String,
      latencyMs: Schema.Number,
      linkedContextDigest: Schema.String,
    }),
  ),
);
const decodeResults = Schema.decodeUnknownEffect(Results);

export const prepareTitles = Effect.fn("threadTitles.prepare")(function* (
  outputDirectory: string,
  baselinePath: string | undefined,
) {
  const fs = yield* FileSystem.FileSystem;
  const baseline = baselinePath
    ? yield* fs.readFileString(baselinePath).pipe(Effect.flatMap(decodeResults))
    : [];
  const cases = threadTitleEvaluationCases.map((fixture) => {
    const previous = baseline.find((entry) => entry.id === fixture.id);
    if (baselinePath && !previous) throw new Error(`Baseline is missing ${fixture.id}.`);
    return { fixture, previous };
  });
  yield* fs.makeDirectory(outputDirectory, { recursive: true });
  return cases;
});
