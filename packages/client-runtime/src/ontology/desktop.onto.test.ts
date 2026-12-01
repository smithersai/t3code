import * as NodeServices from "@effect/platform-node/NodeServices";
import { lower, Onto } from "@t3tools/onto";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import { describe, expect, it } from "vite-plus/test";

import * as Desktop from "./desktop.onto.vibe";

describe("desktop.onto", () => {
  it("desktop.onto.vibe is exactly what desktop.onto lowers to", async () => {
    const { code, lowered } = await Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const source = yield* fs.readFileString(`${import.meta.dirname}/desktop.onto`);
      return {
        code: (yield* lower(source)).code,
        lowered: yield* fs.readFileString(`${import.meta.dirname}/desktop.onto.vibe`),
      };
    }).pipe(Effect.provide(NodeServices.layer), Effect.runPromise);
    expect(code).toBe(lowered);
  });

  it("says what a user may do to the update in each state", () => {
    const userActions = (state: Desktop.UpdateStatus) =>
      Onto.validActions(Desktop.ontology, "DesktopUpdate", state, "user").map(
        (action) => action.name,
      );
    expect(userActions("disabled")).toEqual([]);
    expect(userActions("idle")).toEqual(["CheckForUpdate"]);
    expect(userActions("checking")).toEqual([]);
    expect(userActions("available")).toEqual(["CheckForUpdate", "StartDownload"]);
    expect(userActions("downloading")).toEqual([]);
    expect(userActions("downloaded")).toEqual(["CheckForUpdate", "InstallUpdate"]);
    expect(userActions("error")).toEqual(["CheckForUpdate", "InstallUpdate"]);
  });

  it("gives every state the lifecycle declares, in the contract's order", () => {
    expect(Desktop.UpdateStatusStates).toEqual([
      "disabled",
      "idle",
      "checking",
      "up-to-date",
      "available",
      "downloading",
      "downloaded",
      "error",
    ]);
  });
});
