// @effect-diagnostics globalTimers:off -- The broker's request deadlines run outside the Effect runtime.
// The activation protocol is Vibe (DesktopAppActivationBrokering.vibe); this file gives it the
// platform timers and keeps the path existing importers use.
import { DesktopAppActivationBrokerCore } from "./DesktopAppActivationBrokering.vibe";

export class DesktopAppActivationBroker extends DesktopAppActivationBrokerCore {
  constructor(input: { readonly requestTimeoutMs: number; readonly activate: () => void }) {
    super({
      ...input,
      schedule: (run, delayMs) => {
        const timer = setTimeout(run, delayMs);
        return () => clearTimeout(timer);
      },
    });
  }
}
