import * as NodeServices from "@effect/platform-node/NodeServices";
import type { RunId, RuntimeRequestId } from "@t3tools/contracts";
import { analyze, lower } from "@t3tools/onto";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as fc from "fast-check";
import { assert, describe, it } from "vite-plus/test";

import { pendingRequestOffers, queuedRunOffers } from "./offers.vibe";
import * as Ontology from "./t3code.onto.vibe";
import * as Web from "./web.onto.vibe";

const SERVER_ONTOLOGY = `${import.meta.dirname}/../../../server/src/ontology`;
const read = (path: string) =>
  Effect.runPromise(
    FileSystem.FileSystem.pipe(
      Effect.flatMap((fs) => fs.readFileString(path)),
      Effect.provide(NodeServices.layer),
    ),
  );
const BASE_SOURCE = await read(`${SERVER_ONTOLOGY}/t3code.onto`);
const WEB_SOURCE = await read(`${import.meta.dirname}/web.onto`);
const base = { ontology: analyze(BASE_SOURCE).ontology, module: "./t3code.onto.vibe" };

const run = (status: Ontology.RunStatus, id = "run-1") =>
  ({ id: id as RunId, status }) as unknown as Ontology.Run;
const request = (
  status: Ontology.RuntimeRequestStatus,
  capability: "live" | "message" | "not_resumable",
  kind: Ontology.RuntimeRequest["kind"] = "user_input",
) =>
  ({
    id: "request-1" as RuntimeRequestId,
    status,
    kind,
    responseCapability:
      capability === "not_resumable"
        ? { type: capability, reason: "The provider session ended." }
        : { type: capability },
  }) as unknown as Ontology.RuntimeRequest;

describe("the web ontology", () => {
  it("web.onto.vibe is exactly what web.onto lowers to against the server ontology", async () => {
    const lowered = await Effect.runPromise(lower(WEB_SOURCE, { base }));
    assert.strictEqual(lowered.code, await read(`${import.meta.dirname}/web.onto.vibe`));
  });

  it("the web's copy of the lowered server ontology is exactly what t3code.onto lowers to", async () => {
    const lowered = await Effect.runPromise(lower(BASE_SOURCE));
    assert.strictEqual(lowered.code, await read(`${import.meta.dirname}/t3code.onto.vibe`));
    assert.strictEqual(lowered.code, await read(`${SERVER_ONTOLOGY}/t3code.onto.vibe`));
  });

  it("every action a user may run is offered by a screen, and screens offer nothing else", () => {
    const userActions = Ontology.ontology.actions
      .filter((action) => action.actors.includes("user"))
      .map((action) => action.name);
    const offered = new Set(Web.screens.flatMap((screen): ReadonlyArray<string> => screen.offers));
    assert.deepStrictEqual([...offered].sort(), [...userActions].sort());
    assert.strictEqual(Web.screens.length, 7);
  });

  it("a screen that offers an action the ontology does not declare does not compile", () => {
    const source = WEB_SOURCE.replace("offers UnarchiveThread", "offers UnarchiveThread, PurgeThread");
    const messages = analyze(source, base).diagnostics.map((diagnostic) => diagnostic.message);
    assert.ok(WEB_SOURCE.includes("offers UnarchiveThread"));
    assert.strictEqual(messages.length, 1);
    assert.match(messages[0] ?? "", /^screen ArchivedThreads offers `PurgeThread`, which is not a declared action\./);
  });

  it("a user action no screen offers does not compile", () => {
    const source = WEB_SOURCE.replace("  offers ReleaseProviderSession\n", "");
    assert.deepStrictEqual(
      analyze(source, base).diagnostics.map((diagnostic) => diagnostic.message),
      [
        'action ReleaseProviderSession may be run by a user, and no screen offers it. Add `offers ReleaseProviderSession` to a screen that shows ProviderSession, or `omits ReleaseProviderSession "why"`.',
      ],
    );
  });
});

describe("what the queue offers on a row", () => {
  it("offers everything on a queued run and nothing on a row that is not saved yet", () => {
    assert.deepStrictEqual(queuedRunOffers(run("queued")), {
      start: { enabled: true, reason: null, cause: null },
      edit: { enabled: true, reason: null, cause: null },
      cancel: { enabled: true, reason: null, cause: null },
    });
    const unsaved = queuedRunOffers(null);
    assert.deepStrictEqual(
      [unsaved.start.enabled, unsaved.edit.enabled, unsaved.cancel.enabled],
      [false, false, false],
    );
  });

  it("refuses with the server's own sentence once the run has left the queue", () => {
    assert.deepStrictEqual(queuedRunOffers(run("running", "run-7")).cancel, {
      enabled: false,
      reason: "Run run-7 is not queued.",
      cause: "InvalidState",
    });
  });

  // Property: for every state a run can be in, each queue control is enabled
  // exactly when the lifecycle has a move for its action out of that state.
  it("enables each control exactly where the run lifecycle allows its action", () => {
    fc.assert(
      fc.property(fc.constantFrom(...Ontology.RunStatusStates), fc.string(), (status, id) => {
        const offers = queuedRunOffers(run(status, id));
        const moves = Ontology.RunStatusMoves(status);
        assert.strictEqual(offers.start.enabled, (moves.StartQueuedRun ?? []).length > 0);
        assert.strictEqual(offers.edit.enabled, (moves.EditQueuedRun ?? []).length > 0);
        assert.strictEqual(offers.cancel.enabled, (moves.CancelQueuedRun ?? []).length > 0);
        // What the control replaced: every queue button was enabled for a queued run only.
        assert.strictEqual(offers.cancel.enabled, status === "queued");
        if (!offers.cancel.enabled) assert.strictEqual(offers.cancel.reason, `Run ${id} is not queued.`);
      }),
      { seed: 20261201, numRuns: 300 },
    );
  });
});

describe("states this client's ontology does not know", () => {
  // Found by QueuedRunsControl.browser.test.tsx: a run whose status is not one
  // of the lowered lifecycle's states made the decider's `match` throw during
  // render. Property: for any status at all, asking for offers never throws;
  // a known state gets the lifecycle's answer and an unknown one is left to
  // the server (enabled, no reason).
  const anyStatus = fc.oneof(
    fc.constantFrom<unknown>(...Ontology.RunStatusStates),
    fc.string(),
    fc.constantFrom<unknown>(undefined, null, 0, {}, "idle", "paused"),
  );

  it("never throws for a run in any state, and leaves an unknown state to the server", () => {
    fc.assert(
      fc.property(anyStatus, (status) => {
        const offers = queuedRunOffers({ id: "run-1", status } as unknown as Ontology.Run);
        const known = (Ontology.RunStatusStates as ReadonlyArray<unknown>).includes(status);
        assert.strictEqual(offers.cancel.enabled, known ? status === "queued" : true);
        assert.strictEqual(offers.start.enabled, offers.cancel.enabled);
        if (!known) assert.strictEqual(offers.cancel.reason, null);
      }),
      { seed: 20261201, numRuns: 500 },
    );
  });

  it("never throws for a request in any state, and leaves an unknown state to the server", () => {
    fc.assert(
      fc.property(anyStatus, (status) => {
        const item = { ...request("pending", "live"), status } as unknown as Ontology.RuntimeRequest;
        const offers = pendingRequestOffers([item], "request-1" as RuntimeRequestId);
        const known = (Ontology.RuntimeRequestStatusStates as ReadonlyArray<unknown>).includes(status);
        assert.strictEqual(offers.respond.enabled, known ? status === "pending" : true);
      }),
      { seed: 20261201, numRuns: 500 },
    );
  });
});

describe("what the pending-requests panel offers on a request", () => {
  it("refuses a request that is not in the thread", () => {
    assert.deepStrictEqual(pendingRequestOffers([], "request-9" as RuntimeRequestId).respond, {
      enabled: false,
      reason: "Runtime request request-9 was not found.",
      cause: "Missing",
    });
  });

  it("gives the provider's reason when the request cannot be resumed", () => {
    const offers = pendingRequestOffers([request("pending", "not_resumable")], "request-1" as RuntimeRequestId);
    assert.deepStrictEqual(offers.respond, {
      enabled: false,
      reason: "The provider session ended.",
      cause: "NotResumable",
    });
  });

  // Property: for a pending request, "may respond" is exactly the condition the
  // hook used to write by hand (`responseCapability !== "not_resumable"`), and
  // a request that is no longer pending is never answerable.
  it("agrees with the hand-written capability check it replaced, for every state and capability", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...Ontology.RuntimeRequestStatusStates),
        fc.constantFrom("live" as const, "message" as const, "not_resumable" as const),
        fc.constantFrom("user_input" as const, "command" as const, "permission" as const),
        (status, capability, kind) => {
          const offers = pendingRequestOffers([request(status, capability, kind)], "request-1" as RuntimeRequestId);
          assert.strictEqual(offers.respond.enabled, status === "pending" && capability !== "not_resumable");
          assert.strictEqual(
            offers.dismiss.enabled,
            status === "pending" && kind === "user_input" && capability === "message",
          );
          assert.strictEqual(offers.respond.enabled, offers.respond.reason === null);
        },
      ),
      { seed: 20261201, numRuns: 300 },
    );
  });
});
