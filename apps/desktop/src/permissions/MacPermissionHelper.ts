// @effect-diagnostics globalTimers:off -- Poll TCC only while the native permission helper is open.
// The permission helper is Vibe (MacPermissionPrompts.vibe); this file gives it the platform
// timer and keeps the path existing importers use.
import { MacPermissionHelperCore } from "./MacPermissionPrompts.vibe";

export * from "./MacPermissionPrompts.vibe";

export class MacPermissionHelper extends MacPermissionHelperCore {
  /** @throws {never} */
  constructor() {
    super((run, intervalMs) => {
      const timer = setInterval(run, intervalMs);
      return () => clearInterval(timer);
    });
  }
}
