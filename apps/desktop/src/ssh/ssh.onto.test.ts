import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import { lower, Onto } from "@t3tools/onto";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schema from "effect/Schema";

import type { PendingSshPasswordPrompt } from "./DesktopSshPasswordPrompts.vibe";
import * as Ssh from "./ssh.onto.vibe";

const RequestId = Schema.Literals(["a", "b", "c", "d"]);

describe("ssh.onto", () => {
  it.effect("ssh.onto.vibe is exactly what ssh.onto lowers to", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const source = yield* fs.readFileString(`${import.meta.dirname}/ssh.onto`);
      const lowered = yield* fs.readFileString(`${import.meta.dirname}/ssh.onto.vibe`);
      assert.strictEqual((yield* lower(source)).code, lowered);
    }).pipe(Effect.provide(NodeServices.layer)),
  );

  it("lets the user answer or decline only a pending prompt", () => {
    const userActions = (state: Ssh.SshPromptState) =>
      Onto.validActions(Ssh.ontology, "SshPasswordPrompt", state, "user").map(
        (action) => action.name,
      );
    assert.deepStrictEqual(userActions("pending"), ["SubmitSshPassword", "DeclineSshPrompt"]);
    assert.deepStrictEqual(userActions("answered"), []);
  });

  // The class of input: any set of pending prompts, any answer for any request id,
  // with or without a password. An answer settles exactly the prompt it names while
  // that prompt is pending, and is refused as expired otherwise.
  it.prop(
    "settles a prompt only while it is pending",
    {
      pending: Schema.Array(RequestId),
      requestId: RequestId,
      password: Schema.NullOr(Schema.String),
    },
    ({ pending, requestId, password }) => {
      const prompts = new Map<string, PendingSshPasswordPrompt>(
        pending.map((id) => [
          id,
          { requestId: id, destination: `host-${id}`, deferred: undefined as never },
        ]),
      );
      const entry = prompts.get(requestId);
      const settled =
        password === null
          ? Ssh.decideDeclineSshPrompt(entry, { requestId })
          : Ssh.decideSubmitSshPassword(entry, { requestId });
      if (entry === undefined) {
        assert.strictEqual(settled._tag, "Refused");
        assert.strictEqual(
          settled._tag === "Refused" ? settled.message : "",
          "SSH password prompt expired. Try connecting again.",
        );
      } else {
        assert.strictEqual(settled._tag, "Allowed");
        assert.strictEqual(settled._tag === "Allowed" ? settled.object : undefined, entry);
        assert.deepStrictEqual(settled._tag === "Allowed" ? settled.targets : [], [
          password === null ? "declined" : "answered",
        ]);
      }
    },
    { arbitrary: { seed: 20261201, runs: 200 } },
  );
});
