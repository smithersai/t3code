import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { lower, Onto } from "@t3tools/onto";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import * as Ontology from "./t3code.onto.vibe";

it.effect("t3code.onto.vibe is exactly what t3code.onto lowers to", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const source = yield* fs.readFileString(`${import.meta.dirname}/t3code.onto`);
    const lowered = yield* lower(source);
    assert.strictEqual(lowered.code, yield* fs.readFileString(`${import.meta.dirname}/t3code.onto.vibe`));
  }).pipe(Effect.provide(NodeServices.layer)),
);

it("the lowered ontology says what a user may do to a pending request", () => {
  assert.deepStrictEqual(
    Onto.validActions(Ontology.ontology, "RuntimeRequest", "pending", "user").map(
      (action) => action.name,
    ),
    ["RespondToRuntimeRequest", "DismissUserInput"],
  );
  assert.deepStrictEqual(Onto.validActions(Ontology.ontology, "RuntimeRequest", "resolved", "user"), []);
});

it("a decider refuses a missing object with the server's own message", () => {
  const decision = Ontology.decideCancelQueuedRun(undefined, { runId: "run-1" as never });
  assert.deepStrictEqual(decision, {
    _tag: "Refused",
    action: "CancelQueuedRun",
    cause: "Missing",
    message: "Run run-1 is not queued.",
  });
});
