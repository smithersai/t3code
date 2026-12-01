import { assert, describe, it } from "@effect/vitest";
import * as Ontology from "@t3tools/contracts/ontology";
import * as Schema from "effect/Schema";

import { awaitsUserResponse } from "./runtime-request-response.vibe";

describe("awaitsUserResponse", () => {
  // The class of input: a request in every state the ontology declares. The
  // shell's pending request is the one the user may still answer, which the
  // hand-written selector called `status === "pending"`.
  it.prop(
    "awaits a response exactly in the state the hand-written selector picked",
    { status: Schema.Literals(Ontology.RuntimeRequestStatusStates) },
    ({ status }) => {
      assert.strictEqual(awaitsUserResponse({ status }), status === "pending");
    },
    { arbitrary: { seed: 20261201, runs: 200 } },
  );
});
