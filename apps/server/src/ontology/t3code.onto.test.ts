import * as NodeFS from "node:fs";

import { assert, it } from "@effect/vitest";
import { lower, Onto } from "@t3tools/onto";
import * as Effect from "effect/Effect";

import * as Ontology from "./t3code.onto.vibe";

const read = (name: string) => NodeFS.readFileSync(new URL(name, import.meta.url), "utf8");

it.effect("t3code.onto.vibe is exactly what t3code.onto lowers to", () =>
  Effect.gen(function* () {
    const lowered = yield* lower(read("./t3code.onto"));
    assert.strictEqual(lowered.code, read("./t3code.onto.vibe"));
  }),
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
