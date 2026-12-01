// @effect-diagnostics globalDate:off globalTimers:off -- Key events arrive in a synchronous before-input-event handler, outside any Effect runtime.
// The quit shortcut's state machine is Vibe (QuitHoldShortcut.vibe); this file gives it the
// platform clock and timers, and keeps the path existing importers use.
import { makeQuitShortcutMachine, type QuitShortcutOptions } from "./QuitHoldShortcut.vibe";

export {
  QUIT_DOUBLE_PRESS_MS,
  QUIT_HOLD_DURATION_MS,
  type QuitHoldKeyInput,
  type QuitShortcutOptions,
} from "./QuitHoldShortcut.vibe";

export function makeQuitShortcutHandler(options: QuitShortcutOptions) {
  return makeQuitShortcutMachine({
    ...options,
    now: () => Date.now(),
    schedule: (run, delayMs) => {
      const timer = setTimeout(run, delayMs);
      return () => clearTimeout(timer);
    },
  });
}
