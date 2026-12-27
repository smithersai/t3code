import { describe, expect, it } from "vite-plus/test";

import { beginForegroundHandoff, isForegroundHandoffActive } from "./foreground-handoff";

describe("foreground handoff", () => {
  it("is inactive before any handoff begins", () => {
    expect(isForegroundHandoffActive()).toBe(false);
  });

  it("tolerates an end function called twice", () => {
    const endFirst = beginForegroundHandoff();
    const endSecond = beginForegroundHandoff();
    endFirst();
    endFirst();
    expect(isForegroundHandoffActive()).toBe(true);
    endSecond();
    expect(isForegroundHandoffActive()).toBe(false);
  });

  it("stays active for the older handoff when the newer one ends first", () => {
    const endOlder = beginForegroundHandoff();
    const endNewer = beginForegroundHandoff();
    endNewer();
    expect(isForegroundHandoffActive()).toBe(true);
    endOlder();
    expect(isForegroundHandoffActive()).toBe(false);
  });

  it("ignores a completed handoff's end function during a later handoff", () => {
    const endFirst = beginForegroundHandoff();
    endFirst();
    expect(isForegroundHandoffActive()).toBe(false);

    const endSecond = beginForegroundHandoff();
    endFirst();
    expect(isForegroundHandoffActive()).toBe(true);
    endSecond();
    expect(isForegroundHandoffActive()).toBe(false);
  });
});
