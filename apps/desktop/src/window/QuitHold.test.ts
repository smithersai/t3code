import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  makeQuitShortcutHandler,
  QUIT_DOUBLE_PRESS_MS,
  QUIT_HOLD_DURATION_MS,
} from "./QuitHold.ts";
import type { QuitHoldKeyInput } from "./QuitHold.ts";
import type { QuitConfirmationMode, QuitShortcutHintEvent } from "@t3tools/contracts";

const DOUBLE_CLICK_DOWN = { state: "down", mode: "double-click" } as const;
const HOLD_DOWN = { state: "down", mode: "hold" } as const;
const UP = { state: "up" } as const;

function makeInput(overrides: Partial<QuitHoldKeyInput>): QuitHoldKeyInput {
  return {
    type: "keyDown",
    key: "q",
    meta: true,
    control: false,
    alt: false,
    shift: false,
    isAutoRepeat: false,
    ...overrides,
  };
}

function makeHarness(options?: {
  mode?: QuitConfirmationMode;
  platform?: NodeJS.Platform;
  getMode?: () => Promise<QuitConfirmationMode>;
}) {
  const notifications: Array<QuitShortcutHintEvent> = [];
  const concealWindow = vi.fn();
  const quit = vi.fn();
  const handler = makeQuitShortcutHandler({
    platform: options?.platform ?? "darwin",
    getMode: options?.getMode ?? (() => Promise.resolve(options?.mode ?? "hold")),
    notify: (event) => notifications.push(event),
    concealWindow,
    quit,
  });
  const preventDefault = vi.fn();
  const send = async (input: QuitHoldKeyInput) => {
    handler({ preventDefault }, input);
    await Promise.resolve();
    await Promise.resolve();
  };
  const holdFor = async (
    durationMs: number,
    repeatOverrides: Partial<QuitHoldKeyInput> = {},
    intervalMs = 100,
  ) => {
    for (let elapsed = 0; elapsed < durationMs; elapsed += intervalMs) {
      vi.advanceTimersByTime(intervalMs);
      await send(makeInput({ isAutoRepeat: true, ...repeatOverrides }));
    }
  };
  return { notifications, concealWindow, quit, preventDefault, send, holdFor };
}

describe("makeQuitShortcutHandler", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(["darwin", "linux", "win32"] as const)(
    "quits on Q release only when a repeat confirms the hold on %s",
    async (platform) => {
      const modifiers = { meta: platform === "darwin", control: platform !== "darwin" };
      const times = [400, 800, 1199, 1200, 1201, 1600];
      for (let mask = 0; mask < 2 ** times.length; mask++) {
        const repeats = times.filter((_, index) => (mask & (1 << index)) !== 0);
        const trace = `repeats at [${repeats.join(", ")}] ms`;
        const harness = makeHarness({ platform });
        await harness.send(makeInput(modifiers));
        let elapsed = 0;
        for (const at of repeats) {
          vi.advanceTimersByTime(at - elapsed);
          await harness.send(makeInput({ ...modifiers, isAutoRepeat: true }));
          elapsed = at;
        }

        // Release before even the earliest confirmed hold can time out.
        vi.advanceTimersByTime(1601 - elapsed);
        const confirmed = repeats.some((at) => at >= 1200);
        expect(harness.preventDefault, trace).toHaveBeenCalledTimes(1 + repeats.length);
        expect(harness.concealWindow, trace).toHaveBeenCalledTimes(confirmed ? 1 : 0);
        expect(harness.quit, trace).not.toHaveBeenCalled();
        expect(harness.notifications, trace).toEqual([HOLD_DOWN]);

        await harness.send(makeInput({ ...modifiers, type: "keyUp" }));
        expect(harness.quit, trace).toHaveBeenCalledTimes(confirmed ? 1 : 0);
        vi.runAllTimers();
        expect(harness.quit, trace).toHaveBeenCalledTimes(confirmed ? 1 : 0);
        expect(harness.notifications, trace).toEqual([HOLD_DOWN, UP]);
      }
    },
  );

  it.each([
    { cadence: 400, lastInterval: 100, grace: 600 },
    { cadence: 100, lastInterval: 400, grace: 800 },
  ])(
    "waits for $grace ms of quiet after the last repeat when Q keyUp is lost",
    async ({ cadence, lastInterval, grace }) => {
      const harness = makeHarness();
      await harness.send(makeInput({}));
      await harness.holdFor(QUIT_HOLD_DURATION_MS, {}, cadence);
      vi.advanceTimersByTime(lastInterval);
      await harness.send(makeInput({ isAutoRepeat: true }));
      vi.advanceTimersByTime(grace - 1);
      expect(harness.concealWindow).toHaveBeenCalledTimes(1);
      expect(harness.quit).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(harness.quit).toHaveBeenCalledTimes(1);
      expect(harness.notifications).toEqual([HOLD_DOWN, UP]);
    },
  );

  it("disarms a lost key press without quitting when no repeat confirms the hold", async () => {
    const harness = makeHarness();
    await harness.send(makeInput({}));
    vi.runAllTimers();
    expect(harness.notifications).toEqual([HOLD_DOWN, UP]);
    await harness.send(makeInput({ isAutoRepeat: true }));
    await harness.send(makeInput({ type: "keyUp" }));
    expect(harness.concealWindow).not.toHaveBeenCalled();
    expect(harness.quit).not.toHaveBeenCalled();
  });

  it("honors direct mode when the key is released before its mode read settles", async () => {
    let resolveMode: ((mode: QuitConfirmationMode) => void) | undefined;
    const harness = makeHarness({
      getMode: () =>
        new Promise((resolve) => {
          resolveMode = resolve;
        }),
    });
    await harness.send(makeInput({}));
    await harness.send(makeInput({ type: "keyUp" }));

    resolveMode?.("direct");
    await Promise.resolve();
    await Promise.resolve();

    expect(harness.quit).toHaveBeenCalledTimes(1);
    expect(harness.notifications).toEqual([]);
  });

  it("does not arm hold mode after a released key's mode read settles", async () => {
    let resolveMode: ((mode: QuitConfirmationMode) => void) | undefined;
    const harness = makeHarness({
      getMode: () =>
        new Promise((resolve) => {
          resolveMode = resolve;
        }),
    });
    await harness.send(makeInput({}));
    await harness.send(makeInput({ type: "keyUp" }));

    resolveMode?.("hold");
    await Promise.resolve();
    await Promise.resolve();

    expect(harness.quit).not.toHaveBeenCalled();
    expect(harness.notifications).toEqual([]);
  });

  it.each([499, 500, 501])(
    "measures a second press at %i ms from keyDown even when the mode arrives late",
    async (gap) => {
      const read = Promise.withResolvers<QuitConfirmationMode>();
      const harness = makeHarness({ getMode: () => read.promise });
      await harness.send(makeInput({}));
      await harness.send(makeInput({ type: "keyUp" }));
      vi.advanceTimersByTime(450);
      read.resolve("double-click");
      await read.promise;
      expect(harness.notifications).toEqual([DOUBLE_CLICK_DOWN]);

      vi.advanceTimersByTime(gap - 450);
      expect(harness.notifications).toEqual(
        gap < 500 ? [DOUBLE_CLICK_DOWN] : [DOUBLE_CLICK_DOWN, UP],
      );
      await harness.send(makeInput({}));
      expect(harness.quit).toHaveBeenCalledTimes(gap <= 500 ? 1 : 0);
      expect(harness.notifications).toEqual(
        gap <= 500 ? [DOUBLE_CLICK_DOWN, UP] : [DOUBLE_CLICK_DOWN, UP, DOUBLE_CLICK_DOWN],
      );
    },
  );

  it.each(["direct", "hold", "double-click"] as const)(
    "quits on a quick second press without waiting for a pending %s mode read",
    async (mode) => {
      const resolvers: Array<(mode: QuitConfirmationMode) => void> = [];
      const harness = makeHarness({
        getMode: () => new Promise((resolve) => resolvers.push(resolve)),
      });
      await harness.send(makeInput({}));
      await harness.send(makeInput({ type: "keyUp" }));
      vi.advanceTimersByTime(QUIT_DOUBLE_PRESS_MS - 100);
      await harness.send(makeInput({}));

      expect(harness.quit).toHaveBeenCalledTimes(1);
      expect(harness.notifications).toEqual([]);

      await harness.send(makeInput({ type: "keyUp" }));

      resolvers[0]?.(mode);
      await Promise.resolve();
      await Promise.resolve();

      expect(harness.quit).toHaveBeenCalledTimes(1);
      expect(harness.notifications).toEqual([]);
    },
  );

  it("discards a stale mode resolution from a superseded press", async () => {
    const resolvers: Array<(mode: QuitConfirmationMode) => void> = [];
    const harness = makeHarness({
      getMode: () => new Promise((resolve) => resolvers.push(resolve)),
    });
    await harness.send(makeInput({}));
    await harness.send(makeInput({ type: "keyUp" }));
    vi.advanceTimersByTime(QUIT_DOUBLE_PRESS_MS + 100);
    await harness.send(makeInput({}));
    expect(resolvers).toHaveLength(2);

    resolvers[0]?.("direct");
    await Promise.resolve();
    await Promise.resolve();
    expect(harness.quit).not.toHaveBeenCalled();

    resolvers[1]?.("hold");
    await harness.holdFor(QUIT_HOLD_DURATION_MS + 200);
    await harness.send(makeInput({ type: "keyUp" }));
    expect(harness.quit).toHaveBeenCalledTimes(1);
  });

  it("does not count an interrupted press toward a double press", async () => {
    const harness = makeHarness({ mode: "double-click" });
    await harness.send(makeInput({}));
    await harness.send(makeInput({ shift: true }));
    await harness.send(makeInput({}));
    expect(harness.quit).not.toHaveBeenCalled();
    expect(harness.notifications).toEqual([DOUBLE_CLICK_DOWN, UP, DOUBLE_CLICK_DOWN]);
  });
});
