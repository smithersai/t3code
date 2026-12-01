// The gate refuses a thread command exactly when the shared ontology's decider refuses it on the
// thread the client holds, with the decider's sentence, and never judges a thread it does not hold.
import { EnvironmentId, ThreadId, type OrchestrationV2ThreadShell } from "@t3tools/contracts";
import * as Ontology from "@t3tools/contracts/ontology";
import * as DateTime from "effect/DateTime";
import * as fc from "fast-check";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const held = vi.hoisted(() => ({ shell: null as { readonly source: unknown } | null }));
vi.mock("../state/entities.vibe", () => ({ readThreadShell: () => held.shell }));

import { threadEnvironment } from "../state/threads.vibe";
import { gated, gatedActions, refusal } from "./gate.vibe";
import { threadOf } from "./offers.vibe";
import * as Web from "./web.onto.vibe";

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
  [threadEnvironment.archive, Ontology.decideArchiveThread],
  [threadEnvironment.unarchive, Ontology.decideUnarchiveThread],
  [threadEnvironment.delete, Ontology.decideDeleteThread],
  [threadEnvironment.settle, Ontology.decideSettleThread],
  [threadEnvironment.unsettle, Ontology.decideUnsettleThread],
  [threadEnvironment.unsnooze, Ontology.decideUnsnoozeThread],
  [threadEnvironment.pin, Ontology.decidePinThread],
  [threadEnvironment.unpin, Ontology.decideUnpinThread],
  [threadEnvironment.reorderPin, Ontology.decideReorderPinnedThread],
  [threadEnvironment.reorderActive, Ontology.decideReorderActiveThread],
  [threadEnvironment.visit, Ontology.decideVisitThread],
  [threadEnvironment.markUnread, Ontology.decideMarkThreadUnread],
  [threadEnvironment.stopSession, Ontology.decideStopThread],
  [threadEnvironment.resumeThreadQueue, Ontology.decideResumeQueue],
  [threadEnvironment.closeGuestShare, Ontology.decideCloseGuestShare],
] as const;

describe("the ontology gate on thread commands", () => {
  beforeEach(() => {
    held.shell = null;
  });

  it("gates only actions a screen offers", () => {
    const offered = new Set(Web.screens.flatMap((screen): ReadonlyArray<string> => screen.offers));
    expect(gatedActions.filter((action) => !offered.has(action))).toEqual([]);
    expect(new Set(gatedActions).size).toBe(gatedActions.length);
    expect(gatedActions.length).toBe(24);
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
    const archive = gated({ ...threadEnvironment.archive, run });
    // `gated` wraps only the commands the gate knows; a copy is not one of them.
    expect(archive.run).toBe(run);
    const result = await gated(threadEnvironment.archive).run(undefined as never, value);
    expect(result._tag).toBe("Failure");
    expect(JSON.stringify(result)).toContain("Thread thread-1 is already archived.");
    expect(JSON.stringify(result)).toContain("thread.archive");
  });

  it("a command with no gate is returned as it is", () => {
    expect(gated(threadEnvironment.startTurn)).toBe(threadEnvironment.startTurn);
  });
});
