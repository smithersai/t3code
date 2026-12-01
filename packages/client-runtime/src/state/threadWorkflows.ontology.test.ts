import * as Ontology from "@t3tools/contracts/ontology";
import * as Onto from "@t3tools/onto/runtime";
import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  canDetachThreadProviderSession,
  deriveThreadQueueWorkflowState,
  getUserQueuedThreadRuns,
  resolveActiveThreadRun,
} from "./threadWorkflows.ts";

const projectionWith = (input: {
  readonly runStatus?: string;
  readonly sessionStatus?: string;
}): OrchestrationV2ThreadProjection =>
  ({
    thread: { id: "thread", activeProviderThreadId: "provider-thread" },
    runs:
      input.runStatus === undefined
        ? []
        : [{ id: "run", status: input.runStatus, ordinal: 1, userMessageId: "message" }],
    messages: [],
    providerTurns: [],
    providerThreads: [
      { id: "provider-thread", appThreadId: "thread", providerSessionId: "session" },
    ],
    providerSessions:
      input.sessionStatus === undefined
        ? []
        : [{ id: "session", status: input.sessionStatus, capabilities: { turns: {} } }],
  }) as unknown as OrchestrationV2ThreadProjection;

describe("thread workflows answer from the ontology", () => {
  it("offers detach in exactly the states ReleaseProviderSession is declared from", () => {
    const answers = Ontology.ProviderSessionStatusStates.map((status) => ({
      status,
      helper: canDetachThreadProviderSession(projectionWith({ sessionStatus: status })),
      declared: Onto.can(Ontology.ontology, "ReleaseProviderSession", status).valid,
    }));
    expect(answers.map((answer) => answer.helper)).toEqual(
      answers.map((answer) => answer.declared),
    );
    // The declaration decides, including the release of an errored session; a stopped one has none.
    expect(answers.find((answer) => answer.status === "stopped")?.helper).toBe(false);
    expect(answers.filter((answer) => answer.helper).length).toBeGreaterThan(0);
    expect(canDetachThreadProviderSession(projectionWith({}))).toBe(false);
  });

  it("treats a run as active or queued exactly when the ontology's derived values do", () => {
    const answers = Ontology.RunStatusStates.map((status) => {
      const projection = projectionWith({ runStatus: status });
      const run = projection.runs[0]!;
      return {
        active: resolveActiveThreadRun(projection) !== null,
        blocking: Ontology.isBlocking(run),
        queued: getUserQueuedThreadRuns(projection).length === 1,
        isQueued: Ontology.isQueued(run),
        listed: deriveThreadQueueWorkflowState(projection).queuedRuns.length === 1,
      };
    });
    expect(answers.map((answer) => answer.active)).toEqual(
      answers.map((answer) => answer.blocking),
    );
    expect(answers.map((answer) => answer.queued)).toEqual(
      answers.map((answer) => answer.isQueued),
    );
    expect(answers.map((answer) => answer.listed)).toEqual(
      answers.map((answer) => answer.isQueued),
    );
  });
});
