import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import { lower, Onto } from "@t3tools/onto";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schema from "effect/Schema";

import { serverUpdateStateForServerVersion } from "../state/server.vibe";
import * as Updates from "./serverUpdate.onto.vibe";

const Stage = Schema.Literals(["downloading", "installing", "resuming"]);
const Version = Schema.Literals(["1.0.0", "1.1.0", "2.0.0"]);
const State = Schema.Union([
  Schema.Struct({ status: Schema.Literal("idle") }),
  Schema.Struct({
    status: Schema.Literal("running"),
    stage: Stage,
    fromVersion: Version,
    targetVersion: Version,
  }),
  Schema.Struct({
    status: Schema.Literal("failed"),
    stage: Stage,
    fromVersion: Version,
    targetVersion: Version,
    message: Schema.String,
  }),
]);

// The rule as it was written by hand before serverUpdate.onto declared it.
function handWritten(
  state: Updates.ServerUpdate,
  serverVersion: string | null,
): Updates.ServerUpdate {
  return state.status === "idle" ||
    state.status === "running" ||
    serverVersion === null ||
    state.fromVersion === serverVersion
    ? state
    : { status: "idle" };
}

describe("serverUpdate.onto", () => {
  it.effect("serverUpdate.onto.vibe is exactly what serverUpdate.onto lowers to", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const source = yield* fs.readFileString(`${import.meta.dirname}/serverUpdate.onto`);
      const lowered = yield* fs.readFileString(`${import.meta.dirname}/serverUpdate.onto.vibe`);
      assert.strictEqual((yield* lower(source)).code, lowered);
    }).pipe(Effect.provide(NodeServices.layer)),
  );

  it("lets a user start an update only when none is running", () => {
    const userActions = (state: Updates.ServerUpdateProgress) =>
      Onto.validActions(Updates.ontology, "ServerUpdate", state, "user").map(
        (action) => action.name,
      );
    assert.deepStrictEqual(userActions("idle"), ["StartServerUpdate"]);
    assert.deepStrictEqual(userActions("running"), []);
    assert.deepStrictEqual(userActions("failed"), ["StartServerUpdate"]);
    const running = Updates.makeServerUpdateRunning({
      stage: "downloading",
      fromVersion: "1.0.0",
      targetVersion: "2.0.0",
    });
    const refused = Updates.decideStartServerUpdate(running, { targetVersion: "2.0.0" });
    assert.strictEqual(refused._tag, "Refused");
    assert.strictEqual(
      refused._tag === "Refused" ? refused.message : "",
      "The server is already updating to 2.0.0.",
    );
  });

  it("builds each state through its constructor and narrows with its guard", () => {
    const failed = Updates.makeServerUpdateFailed({
      stage: "installing",
      fromVersion: "1.0.0",
      targetVersion: "2.0.0",
      message: "No space left.",
    });
    assert.strictEqual(failed.status, "failed");
    assert.isTrue(Updates.isServerUpdateFailed(failed));
    assert.isFalse(Updates.isServerUpdateRunning(failed));
    assert.deepStrictEqual(Updates.makeServerUpdateIdle(), { status: "idle" });
    assert.isTrue(
      Updates.isServerUpdateHandedOff(
        Updates.makeServerUpdateRunning({
          stage: "resuming",
          fromVersion: "1.0.0",
          targetVersion: "2.0.0",
        }),
      ),
    );
    assert.isFalse(Updates.isServerUpdateHandedOff(failed));
  });

  it.prop(
    "forgets a failure exactly when the hand-written rule did",
    { state: State, serverVersion: Schema.NullOr(Version) },
    ({ state, serverVersion }) => {
      assert.deepStrictEqual(
        serverUpdateStateForServerVersion(state, serverVersion),
        handWritten(state, serverVersion),
      );
    },
    { arbitrary: { seed: 20261201, runs: 200 } },
  );
});
