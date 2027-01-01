import { describe, expect, it } from "@effect/vitest";

import type { MuseSubscriptionUsage } from "./protocol.ts";
import { isMuseUsageLimitFailure, museUsageLimitResetAt } from "./usageLimits.ts";

const usage = {
  observedAtMs: 1791447762610,
  tier: "tier-1",
  window: { usedPercent: 0, windowDurationMins: 300, resetsAtMs: 1791465557000 },
  weekly: { usedPercent: 5, resetsAtMs: 1791763200000 },
} satisfies MuseSubscriptionUsage;
const nowMs = usage.observedAtMs;
const realRefusal =
  "API error 429: All credentials for model muse-wonder-1.0-contributor are cooling down (last error: rate_limit_exceeded: Subscription quota exhausted. Your usage window resets at 2026-10-13T10:45:52Z.) (after 10 provider attempts)";

describe("Muse usage limit failures", () => {
  it("recognizes Meta's quota refusal and no other failure", () => {
    expect(
      isMuseUsageLimitFailure(
        "API error 429: Subscription quota exhausted. Your usage window resets soon. (rate_limit_error)",
      ),
    ).toBe(true);
    expect(isMuseUsageLimitFailure(realRefusal)).toBe(true);
    expect(isMuseUsageLimitFailure("HTTP 429: USAGE LIMIT reached")).toBe(true);
    expect(isMuseUsageLimitFailure("Quota exhausted for request 1429")).toBe(false);
    expect(isMuseUsageLimitFailure("Quota exhausted for request 4290")).toBe(false);
    expect(isMuseUsageLimitFailure("API error 429: Rate limit exceeded. (rate_limit_error)")).toBe(
      false,
    );
    expect(isMuseUsageLimitFailure("Subscription quota exhausted.")).toBe(false);
    expect(isMuseUsageLimitFailure(undefined)).toBe(false);
  });

  it("resumes once every exhausted window has reset", () => {
    const sessionOut = { ...usage, window: { ...usage.window, usedPercent: 103 } };
    expect(museUsageLimitResetAt(sessionOut, nowMs)).toBe("2026-10-08T13:19:17.000Z");
    const bothOut = { ...sessionOut, weekly: { ...usage.weekly, usedPercent: 100 } };
    expect(museUsageLimitResetAt(bothOut, nowMs)).toBe("2026-10-12T00:00:00.000Z");
  });

  it("resumes at the first unblocked millisecond across reports and both refusal sources", () => {
    // These four possible reset instants are all in the same UTC second.
    const iso = (at: number) => `2026-10-08T08:22:42.${610 + (at - nowMs)}Z`;
    const resets = [nowMs - 1, nowMs, nowMs + 1, nowMs + 2];
    const windows = [99.99, 100, 100.01].flatMap((usedPercent) =>
      resets.map((resetsAtMs) => ({ usedPercent, resetsAtMs })),
    );
    const reports = [
      undefined,
      ...windows.flatMap((window) =>
        windows.map((weekly) => ({ ...usage, window: { ...usage.window, ...window }, weekly })),
      ),
    ];

    const refusalResets = [undefined, ...resets];
    for (const report of reports) {
      const reported = report ? [report.window, report.weekly] : [];
      for (const typed of refusalResets) {
        for (const named of refusalResets) {
          const refusal = {
            quota: typed === undefined ? undefined : { resetsAtMs: typed },
            message: named === undefined ? undefined : `Quota resets at ${iso(named)}`,
          };
          // Every limit expires by +2 ms, so only these two milliseconds can be blocked.
          const blocked = [nowMs, nowMs + 1].filter(
            (at) =>
              reported.some((window) => window.usedPercent >= 100 && at < window.resetsAtMs) ||
              (typed !== undefined && at < typed) ||
              (named !== undefined && at < named),
          ).length;
          const expected = blocked === 0 ? null : iso(nowMs + blocked);
          expect(
            museUsageLimitResetAt(report, nowMs, refusal),
            JSON.stringify({ report, refusal }),
          ).toBe(expected);
        }
      }
    }
  });

  it("ignores an out-of-range quota without losing a valid offset reset", () => {
    const lastInstant = 8_640_000_000_000_000;
    const message = "Quota resets at 2026-10-13T03:45:52.123-07:00.";
    expect(
      museUsageLimitResetAt(undefined, nowMs, { quota: { resetsAtMs: lastInstant }, message }),
    ).toBe("+275760-09-13T00:00:00.000Z");
    expect(
      museUsageLimitResetAt(undefined, nowMs, { quota: { resetsAtMs: lastInstant + 1 }, message }),
    ).toBe("2026-10-13T10:45:52.123Z");
  });

  it("takes the reset a refusal names or types when no report has one", () => {
    expect(museUsageLimitResetAt(undefined, nowMs, { message: realRefusal })).toBe(
      "2026-10-13T10:45:52.000Z",
    );
    const quota = { resetsAtMs: usage.window.resetsAtMs };
    expect(museUsageLimitResetAt(usage, nowMs, { quota })).toBe("2026-10-08T13:19:17.000Z");
    const weeklyOut = { ...usage, weekly: { ...usage.weekly, usedPercent: 100 } };
    expect(museUsageLimitResetAt(weeklyOut, nowMs, { quota })).toBe("2026-10-12T00:00:00.000Z");
  });

  it("returns no reset for unused windows, expired holds or dates without a time zone", () => {
    expect(museUsageLimitResetAt(undefined, nowMs)).toBeNull();
    expect(museUsageLimitResetAt(usage, nowMs)).toBeNull();
    const sessionOut = { ...usage, window: { ...usage.window, usedPercent: 100 } };
    expect(museUsageLimitResetAt(sessionOut, usage.window.resetsAtMs)).toBeNull();
    const afterNamedReset = Date.parse("2026-10-14T00:00:00Z");
    expect(museUsageLimitResetAt(undefined, afterNamedReset, { message: realRefusal })).toBeNull();
    expect(
      museUsageLimitResetAt(undefined, nowMs, { message: "Quota resets at 2026-10-13T03:45:52" }),
    ).toBeNull();
  });
});
