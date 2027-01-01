import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import {
  MuseItem,
  MuseTokenUsageEvent,
  museApprovalChoices,
  museApprovalOptions,
} from "./protocol.ts";

describe("Muse approval choices", () => {
  it("keeps denied and abort separate when Muse offers both", () => {
    const approval = {
      availableChoices: [
        { choiceId: "deny", label: "Deny", decision: "denied", scope: "once" },
        { choiceId: "abort", label: "Stop", decision: "abort", scope: "once" },
      ],
    };
    const choices = museApprovalChoices(approval);
    expect(choices.get("decline")?.choiceId).toBe("deny");
    expect(choices.get("cancel")?.choiceId).toBe("abort");
    expect(museApprovalOptions(approval)).toEqual([
      { decision: "decline", label: "Deny" },
      { decision: "cancel", label: "Stop" },
    ]);
  });

  it("selects the first offer of the preferred kind for every list of up to three offers", () => {
    const abort = { decision: "abort", scope: "once" };
    const preferences = {
      accept: [{ decision: "approved", scope: "once" }],
      acceptForSession: [
        { decision: "approvedForSession", scope: "session" },
        { decision: "approvedPolicyAmendment", scope: "session" },
      ],
      acceptAlways: [{ decision: "approvedPolicyAmendment", scope: "localPersistent" }],
      decline: [
        { decision: "denied", scope: "once" },
        { decision: "deniedPolicyAmendment", scope: "session" },
        { decision: "deniedPolicyAmendment", scope: "localPersistent" },
        abort,
      ],
      cancel: [abort],
    };
    const offers = [
      ...new Set(Object.values(preferences).flat()),
      { decision: "approvedPolicyAmendment", scope: "once" },
      { decision: "unknown", scope: "once" },
    ];

    function check(list: typeof offers) {
      const availableChoices = list.map((offer, index) => ({
        ...offer,
        choiceId: `id-${index}`,
        label: `Option ${index}`,
      }));
      const expected = new Map<string, (typeof availableChoices)[number]>();
      for (const [decision, preference] of Object.entries(preferences)) {
        const best = preference.find((offer) => list.includes(offer));
        if (best) expected.set(decision, availableChoices[list.indexOf(best)]!);
      }
      expect(museApprovalChoices({ availableChoices }), JSON.stringify(list)).toEqual(expected);
      if (list.length < 3) {
        for (const offer of offers) check([...list, offer]);
      }
    }
    check([]);
  });

  it("labels the selected session offer and shows a shell abort only once as decline", () => {
    const approval = {
      availableChoices: [
        {
          choiceId: "policy",
          label: "Amend policy",
          decision: "approvedPolicyAmendment",
          scope: "session",
        },
        { choiceId: "stop", label: "Stop", decision: "abort", scope: "once" },
        {
          choiceId: "allow",
          label: "Allow this session",
          decision: "approvedForSession",
          scope: "session",
        },
      ],
    };
    expect(museApprovalOptions(approval)).toEqual([
      { decision: "acceptForSession", label: "Allow this session" },
      { decision: "decline", label: "Stop" },
    ]);
  });
});

describe("Muse item revision", () => {
  const decode = Schema.decodeUnknownSync(MuseItem);
  const item = { itemId: "i1", kind: "message", status: "done" };

  it("accepts the first positive revision", () => {
    expect(decode({ ...item, revision: 1 }).revision).toBe(1);
  });

  it("rejects revision zero at the revision field", () => {
    expect(() => decode({ ...item, revision: 0 })).toThrow("revision");
  });
});

describe("Muse token usage event", () => {
  const decode = Schema.decodeUnknownSync(MuseTokenUsageEvent);
  const zeroUsage = {
    inputTokens: 0,
    outputTokens: 0,
    cachedTokens: 0,
    reasoningTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
  };
  const zeroEvent = { turnId: "turn-1", promptTokens: 0, usage: zeroUsage };
  const withCount = (field: string, count: number) =>
    field === "promptTokens"
      ? { ...zeroEvent, promptTokens: count }
      : { ...zeroEvent, usage: { ...zeroUsage, [field]: count } };
  const countFields = ["promptTokens", ...Object.keys(zeroUsage)];

  it("accepts zero for every token count", () => {
    expect(decode(zeroEvent)).toEqual(zeroEvent);
  });

  it.each(countFields)("rejects a negative %s", (field) => {
    expect(() => decode(withCount(field, -1))).toThrow(field);
  });

  it.each(countFields)("rejects a fractional %s", (field) => {
    expect(() => decode(withCount(field, 1.5))).toThrow(field);
  });
});
