// What the web's offers answer on threads and subagents comes from the shared ontology's
// deciders and lifecycles, never from a list of states kept here.
import { ThreadId, type OrchestrationV2ThreadShell } from "@t3tools/contracts";
import * as Ontology from "@t3tools/contracts/ontology";
import * as Onto from "@t3tools/onto/runtime";
import * as DateTime from "effect/DateTime";
import * as fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";

import { stopChangesSubagent, threadOf, threadOffers, type ThreadAction } from "./offers.vibe";

const threadId = ThreadId.make("thread-1");
const at = DateTime.makeUnsafe("2026-12-01T00:00:00.000Z");
const moment = fc.constantFrom(null, at);
const anyShell = fc.record({
  id: fc.constant(threadId),
  archivedAt: moment,
  deletedAt: moment,
  pinnedAt: fc.constantFrom(undefined, null, at),
  settledOverride: fc.constantFrom(null, "settled" as const, "active" as const),
  lastVisitedAt: fc.constantFrom(undefined, null, at),
});

describe("threadOffers", () => {
  it("answers every thread action a web screen offers, as the ontology declares it valid", () => {
    fc.assert(
      fc.property(anyShell, (shell) => {
        const thread = threadOf(shell as unknown as OrchestrationV2ThreadShell);
        const offers = threadOffers(thread);
        const presence = Ontology.presence(thread);
        for (const [action, answer] of Object.entries(offers) as Array<
          [ThreadAction, (typeof offers)[ThreadAction]]
        >) {
          const declared = Ontology.ontology.actions.find((entry) => entry.name === action);
          expect(declared?.object).toBe("Thread");
          // Valid in the presence it is in, and not refused by a rule of its own.
          const valid = Onto.can(Ontology.ontology, action, presence).valid;
          if (!valid) expect(answer.enabled).toBe(false);
          if (answer.enabled) expect(answer.reason).toBeNull();
          else expect(answer.reason).toEqual(expect.any(String));
        }
      }),
      { seed: 20261201, numRuns: 300 },
    );
  });
});

describe("threadOffers on the shell the thread list holds", () => {
  it("answers on the raw shell exactly as the full deciders do on its Thread (property)", () => {
    fc.assert(
      fc.property(anyShell, (shell) => {
        const raw = shell as unknown as OrchestrationV2ThreadShell;
        const thread = threadOf(raw);
        const offers = threadOffers(raw);
        const input = { threadId };
        const deleteDecision = Ontology.decideDeleteThread(thread, {});
        const full: Record<string, boolean> = {
          ArchiveThread: Ontology.decideArchiveThread(thread, input)._tag === "Allowed",
          UnarchiveThread: Ontology.decideUnarchiveThread(thread, input)._tag === "Allowed",
          DeleteThread:
            deleteDecision._tag === "Allowed" &&
            deleteDecision.targets.some((to) => to !== deleteDecision.from),
          PinThread: Ontology.decidePinThread(thread, input)._tag === "Allowed",
          SettleThread: Ontology.decideSettleThread(thread, input)._tag === "Allowed",
          MarkThreadUnread: Ontology.decideMarkThreadUnread(thread, input)._tag === "Allowed",
          StopThread: Ontology.decideStopThread(thread, {})._tag === "Allowed",
          ResumeQueue: Ontology.decideResumeQueue(thread, input)._tag === "Allowed",
        };
        for (const [action, enabled] of Object.entries(full)) {
          expect(offers[action as ThreadAction].enabled).toBe(enabled);
        }
      }),
      { seed: 20261201, numRuns: 300 },
    );
  });
});

describe("stopChangesSubagent", () => {
  it("offers stop exactly in the states StopSubagent moves out of", () => {
    const offered = Ontology.SubagentStatusStates.filter((status) => stopChangesSubagent(status));
    expect(offered).toEqual(["pending", "running", "waiting"]);
    for (const status of Ontology.SubagentStatusStates) {
      const targets = Ontology.SubagentStatusMoves(status).StopSubagent ?? [];
      expect(stopChangesSubagent(status)).toBe(targets.some((to) => to !== status));
    }
  });

  it("leaves a state this client does not know to the server", () => {
    fc.assert(
      fc.property(
        fc
          .string()
          .filter(
            (value) => !(Ontology.SubagentStatusStates as ReadonlyArray<string>).includes(value),
          ),
        (status) => stopChangesSubagent(status),
      ),
      { seed: 20261201, numRuns: 200 },
    );
  });
});
