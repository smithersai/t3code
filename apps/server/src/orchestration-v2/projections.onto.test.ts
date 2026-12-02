import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { OrchestrationV2DomainEvent } from "@t3tools/contracts";
import { lower } from "@t3tools/onto";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import * as Projections from "./projections.onto.vibe";

/** Every `type` literal the contract's domain event union accepts. */
const domainEventTypes = OrchestrationV2DomainEvent.members.flatMap((member) => {
  const type = member.fields.type as unknown as {
    readonly literal?: string;
    readonly literals?: ReadonlyArray<string>;
  };
  return type.literals ?? (type.literal === undefined ? [] : [type.literal]);
});

it.effect("projections.onto.vibe is exactly what projections.onto lowers to", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const source = yield* fs.readFileString(`${import.meta.dirname}/projections.onto`);
    const lowered = yield* lower(source);
    assert.strictEqual(
      lowered.code,
      yield* fs.readFileString(`${import.meta.dirname}/projections.onto.vibe`),
    );
  }).pipe(Effect.provide(NodeServices.layer)),
);

it("the thread projection handles every domain event type, each once", () => {
  assert.isAbove(domainEventTypes.length, 30);
  assert.deepStrictEqual(
    [...Projections.ThreadProjectionEvents].toSorted(),
    [...domainEventTypes].toSorted(),
  );
});
