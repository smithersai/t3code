// The gate refuses a thread command exactly when the shared ontology's decider refuses it on the
// thread the client holds, with the decider's sentence, and never judges a thread it does not hold.
// The same properties as the web app's gate test, against the shared gate any client builds.
import {
  CheckpointId,
  EnvironmentId,
  RunId,
  RuntimeRequestId,
  ThreadId,
  type OrchestrationV2ThreadProjection,
  type OrchestrationV2ThreadShell,
} from "@t3tools/contracts";
import * as Ontology from "@t3tools/contracts/ontology";
import * as DateTime from "effect/DateTime";
import * as Layer from "effect/Layer";
import { Atom } from "effect/reactivity";
import * as fc from "fast-check";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createThreadEnvironmentAtoms } from "../state/threadCommands.vibe";
import { createThreadCommandGate, threadOf } from "./gate.vibe";

const held = {
  shell: null as { readonly source: unknown } | null,
  projection: null as unknown,
};

const commands = createThreadEnvironmentAtoms(
  Atom.runtime(Layer.empty) as never,
  Atom.family((_environmentId: EnvironmentId) => Atom.make(null)),
);
const { gated, gatedActions, refusal } = createThreadCommandGate(commands, {
  threadShell: () => (held.shell?.source ?? null) as OrchestrationV2ThreadShell | null,
  threadProjection: () => held.projection as OrchestrationV2ThreadProjection | null,
});

const environmentId = EnvironmentId.make("environment-1");
const threadId = ThreadId.make("thread-1");
const at = DateTime.makeUnsafe("2026-12-01T00:00:00.000Z");
const moment = fc.constantFrom(null, at);

// The properties of a shell a thread decider reads. The rest of the shell is not read.
const anyShell = fc.record({
  id: fc.constant(threadId),
  archivedAt: moment,
  deletedAt: moment,
  pinnedAt: fc.constantFrom(undefined, null, at),
  settledOverride: fc.constantFrom(null, "settled" as const, "active" as const),
  lastVisitedAt: fc.constantFrom(undefined, null, at),
});
const asShell = (shell: unknown) => shell as OrchestrationV2ThreadShell;
const value = { environmentId, input: { threadId } };

// Each gated command beside the decider it must agree with.
const cases = [
  [commands.archive, Ontology.decideArchiveThread],
  [commands.unarchive, Ontology.decideUnarchiveThread],
  [commands.delete, Ontology.decideDeleteThread],
  [commands.settle, Ontology.decideSettleThread],
  [commands.unsettle, Ontology.decideUnsettleThread],
  [commands.unsnooze, Ontology.decideUnsnoozeThread],
  [commands.pin, Ontology.decidePinThread],
  [commands.unpin, Ontology.decideUnpinThread],
  [commands.reorderPin, Ontology.decideReorderPinnedThread],
  [commands.reorderActive, Ontology.decideReorderActiveThread],
  [commands.visit, Ontology.decideVisitThread],
  [commands.markUnread, Ontology.decideMarkThreadUnread],
  [commands.stopSession, Ontology.decideStopThread],
  [commands.resumeThreadQueue, Ontology.decideResumeQueue],
  [commands.closeGuestShare, Ontology.decideCloseGuestShare],
] as const;

describe("the ontology gate on thread commands", () => {
  beforeEach(() => {
    held.shell = null;
    held.projection = null;
  });

  it("gates the same 33 actions as the web app, each a declared action with a decider", () => {
    expect(new Set(gatedActions).size).toBe(gatedActions.length);
    expect(gatedActions.length).toBe(33);
    for (const action of gatedActions) {
      expect(Ontology.ontology.actions.some((declared) => declared.name === action)).toBe(true);
      expect(typeof (Ontology as Record<string, unknown>)[`decide${action}`]).toBe("function");
    }
  });

  it("refuses exactly what the decider refuses, in its words", () => {
    fc.assert(
      fc.property(anyShell, fc.constantFrom(...cases), (shell, [command, decide]) => {
        held.shell = { source: shell };
        const decision = decide(threadOf(asShell(shell)), { threadId } as never);
        const found = refusal(command, value);
        if (decision._tag === "Allowed") expect(found).toBeNull();
        else expect(found?.message).toBe(decision.message);
      }),
      { seed: 20261201, numRuns: 1000 },
    );
  });

  // A newer server can send a state this client's ontology lacks; such an object is not judged.
  const runStatus = fc.oneof(
    fc.constantFrom<string>(...Ontology.RunStatusStates),
    fc.constant("paused"),
  );
  const runId = RunId.make("run-1");
  const runCases = [
    [commands.cancelQueuedRun, { threadId, runId }, Ontology.decideCancelQueuedRun],
    [commands.editQueuedRun, { threadId, runId, text: "again" }, Ontology.decideEditQueuedRun],
    [commands.retryWorkspacePreparation, { threadId, runId }, Ontology.decideRetryPreparedRun],
    [
      commands.promoteQueuedRun,
      { threadId, queuedRunId: runId, targetRunId: RunId.make("run-2") },
      Ontology.decidePromoteQueuedRunToSteer,
    ],
  ] as const;

  it("judges a run of an open thread as its decider does, and no run in an unknown state", () => {
    fc.assert(
      fc.property(runStatus, fc.constantFrom(...runCases), (status, [command, input, decide]) => {
        const run = { id: runId, status };
        held.projection = { runs: [run], checkpoints: [], runtimeRequests: [] };
        const found = refusal(command, { environmentId, input });
        if (status === "paused") {
          expect(found).toBeNull();
          return;
        }
        const decision = decide(run as never, input as never);
        if (decision._tag === "Allowed") expect(found).toBeNull();
        else expect(found?.message).toBe(decision.message);
      }),
      { seed: 20261201, numRuns: 500 },
    );
  });

  it("judges a checkpoint and a runtime request of an open thread as their deciders do", () => {
    const checkpointId = CheckpointId.make("checkpoint-1");
    const requestId = RuntimeRequestId.make("request-1");
    const capability = fc.constantFrom(
      { type: "live" as const },
      { type: "message" as const },
      { type: "not_resumable" as const, reason: "The provider session ended." },
    );
    fc.assert(
      fc.property(
        fc.constantFrom(...Ontology.CheckpointStatusStates),
        fc.constantFrom(...Ontology.RuntimeRequestStatusStates),
        fc.constantFrom("user_input", "command"),
        capability,
        (checkpointStatus, requestStatus, kind, responseCapability) => {
          const checkpoint = { id: checkpointId, status: checkpointStatus };
          const request = { id: requestId, status: requestStatus, kind, responseCapability };
          held.projection = { runs: [], checkpoints: [checkpoint], runtimeRequests: [request] };
          const expectSame = (
            found: ReturnType<typeof refusal>,
            decision: { readonly _tag: string; readonly message?: string },
          ) => {
            if (decision._tag === "Allowed") expect(found).toBeNull();
            else expect(found?.message).toBe(decision.message);
          };
          expectSame(
            refusal(commands.revertCheckpoint, {
              environmentId,
              input: { threadId, checkpointId },
            }),
            Ontology.decideRollBackToCheckpoint(checkpoint as never, { checkpointId }),
          );
          expectSame(
            refusal(commands.dismissUserInput, { environmentId, input: { threadId, requestId } }),
            Ontology.decideDismissUserInput(request as never, {}),
          );
          expectSame(
            refusal(commands.respondToApproval, {
              environmentId,
              input: { threadId, requestId, decision: "accept" },
            }),
            Ontology.decideRespondToRuntimeRequest(request as never, {
              requestId,
              decision: "accept",
            }),
          );
        },
      ),
      { seed: 20261201, numRuns: 500 },
    );
  });

  it("does not judge an object of a thread no view holds, or one the projection lacks", () => {
    const input = { threadId, runId };
    expect(refusal(commands.cancelQueuedRun, { environmentId, input })).toBeNull();
    held.projection = { runs: [], checkpoints: [], runtimeRequests: [] };
    expect(refusal(commands.cancelQueuedRun, { environmentId, input })).toBeNull();
    held.projection = {
      runs: [{ id: runId, status: "running" }],
      checkpoints: [],
      runtimeRequests: [],
    };
    expect(refusal(commands.cancelQueuedRun, { environmentId, input })?.message).toBe(
      "Run run-1 is not queued.",
    );
    // Stop repairs stale state on the server, so it is sent whatever the client holds.
    expect(refusal(commands.interruptTurn, { environmentId, input })).toBeNull();
  });

  it("does not judge a thread the client does not hold, or holds without the server's shell", () => {
    fc.assert(
      fc.property(fc.constantFrom(...cases), fc.boolean(), ([command], withoutSource) => {
        held.shell = withoutSource ? { source: undefined } : null;
        expect(refusal(command, value)).toBeNull();
      }),
      { seed: 20261201, numRuns: 200 },
    );
  });

  it("a refused command is not run and fails as the server's refusal does", async () => {
    held.shell = { source: { id: threadId, archivedAt: at, deletedAt: null } };
    const run = vi.fn();
    const archive = gated({ ...commands.archive, run });
    // `gated` wraps only the commands the gate knows; a copy is not one of them.
    expect(archive.run).toBe(run);
    const result = await gated(commands.archive).run(undefined as never, value);
    expect(result._tag).toBe("Failure");
    expect(JSON.stringify(result)).toContain("Thread thread-1 is already archived.");
    expect(JSON.stringify(result)).toContain("thread.archive");
  });

  it("a command with no gate is returned as it is", () => {
    expect(gated(commands.startTurn)).toBe(commands.startTurn);
  });
});
