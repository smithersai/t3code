// Mobile submits thread commands through the shared gate: a command the shared ontology
// refuses on a thread this app holds is refused before it is sent, in the ontology's words,
// and a thread the app does not hold is left to the server.
import { EnvironmentId, ThreadId, type OrchestrationV2ThreadShell } from "@t3tools/contracts";
import * as Ontology from "@t3tools/contracts/ontology";
import { threadOf } from "@t3tools/client-runtime/ontology/gate";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "@effect/vitest";
import * as Schema from "effect/Schema";
import { vi } from "vite-plus/test";

const held = vi.hoisted(() => ({ shell: null as unknown }));
vi.mock("./atom-registry.vibe", () => ({
  appAtomRegistry: {
    get: () => (held.shell === null ? null : { source: held.shell }),
    getNodes: () => new Map(),
  },
}));

// Mobile's thread state, built over an empty runtime: the gate only reads what the app holds.
vi.mock("../connection/runtime", () => ({ connectionAtomRuntime: {} }));
vi.mock("../connection/catalog", () => ({ environmentCatalog: {} }));
vi.mock("./shell", () => ({ environmentShell: {} }));
vi.mock("@t3tools/client-runtime/state/threads", async (importOriginal) => {
  const original = await importOriginal<typeof import("@t3tools/client-runtime/state/threads")>();
  const { Atom } = await import("effect/reactivity");
  const Layer = await import("effect/Layer");
  const empty = Atom.make(null);
  return {
    ...original,
    createThreadFamilyAtoms: () => ({}),
    createOlderSettledThreadAtoms: () => ({}),
    createThreadEnvironmentAtoms: (_runtime: unknown, snapshotAtom: never) =>
      original.createThreadEnvironmentAtoms(Atom.runtime(Layer.empty) as never, snapshotAtom),
    createEnvironmentThreadDetailAtoms: () => ({}),
    createEnvironmentThreadShellAtoms: () => ({ threadShellAtom: () => empty }),
    createEnvironmentThreadStateAtoms: () => ({ stateAtom: () => empty }),
  };
});

import { threadCommandGate } from "./threadCommandGate.vibe";
import { threadEnvironment } from "./threads.vibe";

const environmentId = EnvironmentId.make("environment-1");
const threadId = ThreadId.make("thread-1");
const at = DateTime.makeUnsafe("2026-12-01T00:00:00.000Z");
const moment = (set: boolean) => (set ? at : null);
const SETTLED = [null, "settled", "active"] as const;
const shellOf = (flags: {
  readonly archived: boolean;
  readonly deleted: boolean;
  readonly pinned: boolean;
  readonly settled: number;
  readonly visited: boolean;
}) => ({
  id: threadId,
  archivedAt: moment(flags.archived),
  deletedAt: moment(flags.deleted),
  pinnedAt: moment(flags.pinned),
  settledOverride: SETTLED[flags.settled]!,
  lastVisitedAt: moment(flags.visited),
});
const cases = [
  [threadEnvironment.archive, Ontology.decideArchiveThread],
  [threadEnvironment.unarchive, Ontology.decideUnarchiveThread],
  [threadEnvironment.delete, Ontology.decideDeleteThread],
  [threadEnvironment.settle, Ontology.decideSettleThread],
  [threadEnvironment.unsettle, Ontology.decideUnsettleThread],
  [threadEnvironment.snooze, Ontology.decideSnoozeThread],
  [threadEnvironment.unsnooze, Ontology.decideUnsnoozeThread],
  [threadEnvironment.pin, Ontology.decidePinThread],
  [threadEnvironment.unpin, Ontology.decideUnpinThread],
  [threadEnvironment.visit, Ontology.decideVisitThread],
  [threadEnvironment.stopSession, Ontology.decideStopThread],
  [threadEnvironment.resumeThreadQueue, Ontology.decideResumeQueue],
] as const;
const value = { environmentId, input: { threadId } };

describe("mobile's thread command gate", () => {
  it("gates mobile's own thread commands for the 33 actions the shared gate checks", () => {
    expect(threadCommandGate.gatedActions.length).toBe(33);
  });

  // The class of input: any thread mobile may hold, under any command the gate pairs.
  it.prop(
    "refuses exactly what the shared ontology refuses on the thread mobile holds",
    {
      archived: Schema.Boolean,
      deleted: Schema.Boolean,
      pinned: Schema.Boolean,
      settled: Schema.Literals([0, 1, 2]),
      visited: Schema.Boolean,
      command: Schema.Literals(cases.map((_, index) => index)),
    },
    ({ command, ...flags }) => {
      const shell = shellOf(flags);
      held.shell = shell;
      const [gatedCommand, decide] = cases[command]!;
      const decision = decide(threadOf(shell as unknown as OrchestrationV2ThreadShell), {
        threadId,
      } as never);
      const found = threadCommandGate.refusal(gatedCommand, value);
      if (decision._tag === "Allowed") expect(found).toBeNull();
      else expect(found?.message).toBe(decision.message);
    },
    { arbitrary: { seed: 20261201, runs: 500 } },
  );

  it("leaves a thread mobile does not hold to the server", () => {
    held.shell = null;
    for (const [command] of cases) expect(threadCommandGate.refusal(command, value)).toBeNull();
  });

  it("does not send a refused command, and fails it as the server's refusal does", async () => {
    held.shell = { id: threadId, archivedAt: at, deletedAt: null };
    const result = await threadCommandGate
      .gated(threadEnvironment.archive)
      .run(undefined as never, value);
    expect(result._tag).toBe("Failure");
    expect(JSON.stringify(result)).toContain("Thread thread-1 is already archived.");
  });
});
