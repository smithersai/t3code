import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { lower, Onto } from "@t3tools/onto";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schema from "effect/Schema";

import * as PreviewOntology from "./preview.onto.vibe";

it.effect("preview.onto.vibe is exactly what preview.onto lowers to", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const source = yield* fs.readFileString(`${import.meta.dirname}/preview.onto`);
    const lowered = yield* lower(source);
    assert.strictEqual(
      lowered.code,
      yield* fs.readFileString(`${import.meta.dirname}/preview.onto.vibe`),
    );
  }).pipe(Effect.provide(NodeServices.layer)),
);

it("a user navigates only a desktop tab", () => {
  const names = (state: string) =>
    Onto.validActions(PreviewOntology.ontology, "PreviewSession", state, "user").map(
      (action) => action.name,
    );
  assert.deepStrictEqual(names("desktop"), ["NavigatePreview", "ReportPreviewStatus"]);
  assert.deepStrictEqual(names("server"), ["ReportPreviewStatus"]);
});

type Session = Parameters<typeof PreviewOntology.decideNavigatePreview>[0] & {};

it.prop(
  "navigation and status reports are refused exactly where the hand-written runtime checks refused them",
  {
    runtime: Schema.Literals(["absent", "desktop", "server"]),
    serverControlled: Schema.Literals(["absent", "yes", "no"]),
  },
  ({ runtime, serverControlled }) => {
    const session = (runtime === "absent"
      ? { tabId: "tab-1" }
      : { tabId: "tab-1", runtime }) as unknown as Session;
    const flag = serverControlled === "absent" ? undefined : serverControlled === "yes";
    // PreviewManager.navigate and .reportStatus, before preview.onto declared them.
    assert.strictEqual(
      PreviewOntology.decideNavigatePreview(session, {})._tag === "Refused",
      session.runtime === "server",
    );
    assert.strictEqual(
      PreviewOntology.decideReportPreviewStatus(session, { serverControlled: flag === true })
        ._tag === "Refused",
      session.runtime === "server" && !flag,
    );
  },
  { arbitrary: { runs: 200, seed: 20261201 } },
);
