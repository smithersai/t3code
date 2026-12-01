// The client's answers, checked against the module the server decides with:
// apps/server/src/ontology/t3code.onto.vibe, lowered from t3code.onto and
// pinned to it by the server's own test.
import { assert, it } from "@effect/vitest";
import { OrchestrationV2RuntimeRequest } from "@t3tools/contracts";
import { Onto } from "@t3tools/onto";
import * as Schema from "effect/Schema";

import * as Server from "../../../../apps/server/src/ontology/t3code.onto.vibe";
import {
  availableActions,
  availableCommands,
  isAvailable,
  isCommandAvailable,
  NEW,
} from "./actions.vibe";

const ontology = Server.ontology;

it("a user may answer or dismiss a pending runtime request, and nothing once it is resolved", () => {
  assert.deepStrictEqual(
    availableActions(ontology, "RuntimeRequest", "pending").map((action) => action.action),
    ["RespondToRuntimeRequest", "DismissUserInput"],
  );
  assert.deepStrictEqual(availableActions(ontology, "RuntimeRequest", "resolved"), []);
  assert.deepStrictEqual(availableCommands(ontology, "RuntimeRequest", "pending"), [
    "runtime-request.respond",
    "thread.user-input.dismiss",
  ]);
});

it("an available action says what it needs, where it leads and how it may still be refused", () => {
  const respond = availableActions(ontology, "RuntimeRequest", "pending").find(
    (action) => action.action === "RespondToRuntimeRequest",
  );
  assert.deepStrictEqual(respond?.targets, ["resolved"]);
  assert.deepStrictEqual(
    respond?.inputs.map((input) => input.name),
    ["requestId", "decision", "feedback"],
  );
  assert.deepStrictEqual(respond?.refusals, ["NotResumable", "FeedbackNotAllowed"]);
});

it("a queued run may be cancelled by its command until it leaves the queue", () => {
  assert.deepStrictEqual(isCommandAvailable(ontology, "queued-run.cancel", "queued"), {
    available: true,
    reason: "",
  });
  const running = isCommandAvailable(ontology, "queued-run.cancel", "running");
  assert.strictEqual(running.available, false);
  assert.match(
    running.reason,
    /^No\. CancelQueuedRun is not valid while Run is running\. Valid in: queued/,
  );
  assert.deepStrictEqual(isCommandAvailable(ontology, "queued-run.explode", "queued"), {
    available: false,
    reason: "No action declares the command queued-run.explode.",
  });
});

it("an action a provider runs is not offered to a user", () => {
  const providerOnly = ontology.actions.find(
    (action) => !action.actors.includes("user") && action.validIn.length > 0,
  );
  assert.ok(providerOnly !== undefined);
  const state = providerOnly.validIn[0] ?? NEW;
  assert.strictEqual(isAvailable(ontology, providerOnly.name, state, "user").available, false);
  assert.strictEqual(
    isAvailable(ontology, providerOnly.name, state, providerOnly.actors[0]).available,
    true,
  );
});

const states = [...new Set(ontology.lifecycles.flatMap((lifecycle) => lifecycle.states))];
const State = Schema.Literals([NEW, "no-such-state", ...states]);
const ObjectName = Schema.Literals([
  "NoSuchObject",
  ...ontology.objects.map((object) => object.name),
]);
const ActionName = Schema.Literals([
  "NoSuchAction",
  ...ontology.actions.map((action) => action.name),
]);
const Actor = Schema.Literals(["user", "provider", "system"]);

it.prop(
  "for any object, state and actor the client offers exactly what the ontology declares valid",
  [ObjectName, State, Actor],
  ([object, state, actor]) => {
    const offered = availableActions(ontology, object, state, actor);
    assert.deepStrictEqual(
      offered.map((action) => action.action),
      Onto.validActions(ontology, object, state, actor).map((action) => action.name),
    );
    for (const action of offered) {
      assert.deepStrictEqual(isAvailable(ontology, action.action, state, actor), {
        available: true,
        reason: "",
      });
      assert.ok(action.targets.length > 0);
      if (action.command !== null) {
        assert.strictEqual(
          isCommandAvailable(ontology, action.command, state, actor).available,
          true,
        );
      }
    }
  },
  { arbitrary: { seed: 20261201, runs: 400 } },
);

it.prop(
  "for any action, state and actor the client agrees with the server's question and never offers what a decider refuses",
  [ActionName, State, Actor],
  ([name, state, actor]) => {
    const answer = isAvailable(ontology, name, state, actor);
    const declared = ontology.actions.find((action) => action.name === name);
    const server = Onto.can(ontology, name, state);
    const expected =
      server.valid && (declared?.actors.some((candidate) => candidate === actor) ?? false);
    assert.strictEqual(answer.available, expected);
    assert.strictEqual(answer.reason === "", expected);
    if (declared !== undefined) {
      const offered = availableActions(ontology, declared.object, state, actor).some(
        (action) => action.action === name,
      );
      assert.strictEqual(offered, expected);
    }
  },
  { arbitrary: { seed: 20261201, runs: 400 } },
);

it.prop(
  "for any runtime request, the server's decider refuses a wrong state exactly when the client does not offer the action",
  [OrchestrationV2RuntimeRequest],
  ([request]) => {
    const respond = Server.decideRespondToRuntimeRequest(request, { requestId: request.id });
    const cancel = Server.decideCancelRuntimeRequest(request, { requestId: request.id });
    assert.strictEqual(
      respond._tag === "Refused" && respond.cause === "InvalidState",
      !isAvailable(ontology, "RespondToRuntimeRequest", request.status, "user").available,
    );
    const mayCancel = ontology.actions.find((action) => action.name === "CancelRuntimeRequest");
    assert.strictEqual(
      cancel._tag === "Refused" && cancel.cause === "InvalidState",
      !isAvailable(ontology, "CancelRuntimeRequest", request.status, mayCancel?.actors[0])
        .available,
    );
    if (respond._tag === "Allowed") {
      assert.deepStrictEqual(
        availableActions(ontology, "RuntimeRequest", request.status).find(
          (action) => action.action === "RespondToRuntimeRequest",
        )?.targets,
        respond.targets,
      );
    }
  },
  { arbitrary: { seed: 20261201, runs: 300 } },
);
