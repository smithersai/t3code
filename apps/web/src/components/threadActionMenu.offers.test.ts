// The thread menu disables an entry exactly when the shared ontology refuses the action
// behind it on the thread the client holds; it never decides a thread rule of its own.
import { ThreadId, type OrchestrationV2ThreadShell } from "@t3tools/contracts";
import * as Ontology from "@t3tools/contracts/ontology";
import * as DateTime from "effect/DateTime";
import * as fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";

import {
  heldThreadOffers,
  threadOf,
  threadOffers,
  type ThreadOffers,
} from "../ontology/offers.vibe";
import {
  buildThreadActionMenuItems,
  threadMenuAction,
  type ThreadActionMenuState,
} from "./threadActionMenu.logic.vibe";

const threadId = ThreadId.make("thread-1");
const at = DateTime.makeUnsafe("2026-12-01T00:00:00.000Z");
const moment = fc.constantFrom(null, at);

// The properties of a shell a thread decider reads.
const anyShell = fc.record({
  id: fc.constant(threadId),
  archivedAt: moment,
  deletedAt: moment,
  pinnedAt: fc.constantFrom(undefined, null, at),
  settledOverride: fc.constantFrom(null, "settled" as const, "active" as const),
  lastVisitedAt: fc.constantFrom(undefined, null, at),
});
const asShell = (shell: unknown) => shell as OrchestrationV2ThreadShell;

const baseState: ThreadActionMenuState = {
  canOperate: true,
  branch: "main",
  projectFilter: null,
  isPinned: false,
  isSettled: false,
  autoSettleEnabled: true,
  isSnoozed: false,
  canSnoozeNow: true,
  isRegeneratingTitle: false,
  isRunning: false,
  supports: {
    settlement: true,
    autoSettleOptOut: true,
    snooze: true,
    pinning: true,
    titleRegeneration: true,
  },
  snoozePresets: [
    { id: "hour", label: "In 1 hour", whenLabel: "3:00 PM", snoozedUntil: "2026-08-07T15:00:00Z" },
  ],
  canShareWithGuest: true,
};

const disabledIds = (
  offers: ThreadOffers | undefined,
  state: Partial<ThreadActionMenuState> = {},
) =>
  buildThreadActionMenuItems({ ...baseState, ...state, offers })
    .filter((item) => item.disabled === true)
    .map((item) => item.id);

describe("the thread menu asks the ontology", () => {
  it("disables exactly the entries whose action the decider refuses (property)", () => {
    fc.assert(
      fc.property(anyShell, fc.boolean(), fc.boolean(), (shell, pinned, settled) => {
        const thread = threadOf(asShell(shell));
        const offers = threadOffers(thread);
        const items = buildThreadActionMenuItems({
          ...baseState,
          isPinned: pinned,
          isSettled: settled,
          offers,
        });
        for (const item of items) {
          const action = threadMenuAction(item.id);
          if (action === null) {
            expect(item.disabled ?? false).toBe(false);
            continue;
          }
          const decided = offers[action].enabled;
          expect(item.disabled === true).toBe(!decided);
          for (const child of item.children ?? []) {
            if (!decided) expect(child.disabled).toBe(true);
          }
        }
      }),
      { seed: 20261201, numRuns: 300 },
    );
  });

  it("answers each action with the decider of the screen that offers it", () => {
    fc.assert(
      fc.property(anyShell, (shell) => {
        const thread = threadOf(asShell(shell));
        const offers = threadOffers(thread);
        const input = { threadId };
        expect(offers.ArchiveThread.enabled).toBe(
          Ontology.decideArchiveThread(thread, input)._tag === "Allowed",
        );
        expect(offers.UnarchiveThread.enabled).toBe(
          Ontology.decideUnarchiveThread(thread, input)._tag === "Allowed",
        );
        expect(offers.PinThread.enabled).toBe(
          Ontology.decidePinThread(thread, input)._tag === "Allowed",
        );
        expect(offers.MarkThreadUnread.enabled).toBe(
          Ontology.decideMarkThreadUnread(thread, input)._tag === "Allowed",
        );
        const deleteDecision = Ontology.decideDeleteThread(thread, {});
        expect(offers.DeleteThread.enabled).toBe(
          deleteDecision._tag === "Allowed" &&
            deleteDecision.targets.some((to) => to !== deleteDecision.from),
        );
        const refused = Ontology.decideSettleThread(thread, input);
        expect(offers.SettleThread.reason).toBe(
          refused._tag === "Refused" ? refused.message : null,
        );
      }),
      { seed: 20261201, numRuns: 300 },
    );
  });

  it("offers nothing that changes an archived thread except what keeps it archived", () => {
    const thread = threadOf(
      asShell({ id: threadId, archivedAt: at, deletedAt: null, settledOverride: null }),
    );
    expect(disabledIds(threadOffers(thread))).toEqual([
      "pin",
      "settle",
      "snooze",
      "auto-settle",
      "archive",
    ]);
    expect(threadOffers(thread).PinThread.reason).toBe(`Thread ${threadId} is archived.`);
  });

  it("leaves every entry to the server when the client holds no server shell", () => {
    expect(heldThreadOffers(null)).toBeUndefined();
    expect(heldThreadOffers({})).toBeUndefined();
    expect(disabledIds(undefined)).toEqual([]);
  });

  it("still disables what a read-only connection may not do", () => {
    const thread = threadOf(
      asShell({ id: threadId, archivedAt: null, deletedAt: null, settledOverride: null }),
    );
    expect(disabledIds(threadOffers(thread), { canOperate: false })).toEqual([
      "pin",
      "settle",
      "snooze",
      "rename",
      "regenerate-title",
      "auto-settle",
      "archive",
      "delete",
    ]);
  });

  it("lets the archived list unarchive an archived thread and refuses it on a deleted one", () => {
    const archived = threadOf(
      asShell({ id: threadId, archivedAt: at, deletedAt: null, settledOverride: null }),
    );
    expect(threadOffers(archived).UnarchiveThread).toEqual({
      enabled: true,
      reason: null,
      cause: null,
    });
    expect(threadOffers(archived).DeleteThread.enabled).toBe(true);
    const deleted = threadOf(
      asShell({ id: threadId, archivedAt: at, deletedAt: at, settledOverride: null }),
    );
    expect(threadOffers(deleted).UnarchiveThread.reason).toBe(`Thread ${threadId} is deleted.`);
    expect(threadOffers(deleted).DeleteThread.enabled).toBe(false);
  });
});
