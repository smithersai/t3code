// @effect-diagnostics globalTimers:off -- The Electron window-blur handshake uses a native timeout outside any Effect fiber.
// @effect-diagnostics nodeBuiltinImport:off -- This desktop-only platform check reads procfs and resolves Wayland socket paths with Node.
// The snap shot's rules are Vibe (snapShotRules.vibe); this file keeps the platform reads and
// the blur timer, and the path existing importers use.

import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

export * from "./snapShotRules.vibe";

const WINDOW_BLUR_TIMEOUT_MS = 1_000;

export function hideAndWaitForBlur(window: {
  readonly hide: () => void;
  readonly once: (event: "blur", listener: () => void) => unknown;
  readonly removeListener: (event: "blur", listener: () => void) => unknown;
}): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      window.removeListener("blur", onBlur);
      reject(new Error("Timed out waiting for T3 Code to lose focus."));
    }, WINDOW_BLUR_TIMEOUT_MS);
    const onBlur = () => {
      clearTimeout(timeout);
      resolve();
    };
    window.once("blur", onBlur);
    window.hide();
  });
}

export function isWaylandSession(
  platform: NodeJS.Platform,
  environment: NodeJS.ProcessEnv,
): boolean {
  if (platform !== "linux") return false;
  if (
    environment.XDG_SESSION_TYPE?.toLowerCase() === "wayland" ||
    Boolean(environment.WAYLAND_DISPLAY)
  ) {
    return true;
  }
  if (environment.XDG_SESSION_TYPE?.toLowerCase() === "x11") return false;
  const runtimeDirectory = environment.XDG_RUNTIME_DIR;
  if (!runtimeDirectory) return false;
  try {
    const liveSockets = new Set(
      NodeFS.readFileSync("/proc/net/unix", "utf8")
        .split("\n")
        .flatMap((line) => line.match(/\s(\/.*)$/)?.[1] ?? []),
    );
    return NodeFS.readdirSync(runtimeDirectory, { withFileTypes: true }).some(
      (entry) =>
        /^wayland-\d+$/.test(entry.name) &&
        entry.isSocket() &&
        liveSockets.has(NodePath.join(runtimeDirectory, entry.name)),
    );
  } catch {
    return false;
  }
}
