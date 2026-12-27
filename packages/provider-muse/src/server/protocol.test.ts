import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import { MuseItem, MuseTokenUsageEvent, museApprovalChoices } from "./protocol.ts";

describe("Muse approval choices", () => {
  it("keeps denied and abort separate when Muse offers both", () => {
    const choices = museApprovalChoices({
      availableChoices: [
        { choiceId: "deny", label: "Deny", decision: "denied", scope: "once" },
        { choiceId: "abort", label: "Stop", decision: "abort", scope: "once" },
      ],
    });
    expect(choices.get("decline")?.choiceId).toBe("deny");
    expect(choices.get("cancel")?.choiceId).toBe("abort");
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
