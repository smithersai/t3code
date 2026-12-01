// The update button and the desktop's main process ask the same decider. Before this, the
// button offered a download for an update in `error` that the desktop then refused.
import * as Desktop from "@t3tools/client-runtime/ontology/desktop";
import type { DesktopUpdateState } from "@t3tools/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vite-plus/test";

import { canCheckForUpdate, resolveDesktopUpdateButtonAction } from "./desktopUpdate.logic";

const version = fc.option(fc.constantFrom("1.1.0", "1.2.0"), { nil: null });
const anyState: fc.Arbitrary<DesktopUpdateState> = fc.record({
  enabled: fc.boolean(),
  status: fc.constantFrom(...Desktop.UpdateStatusStates),
  channel: fc.constant("latest" as const),
  currentVersion: fc.constant("1.0.0"),
  hostArch: fc.constant("x64" as const),
  appArch: fc.constant("x64" as const),
  runningUnderArm64Translation: fc.constant(false),
  availableVersion: version,
  downloadedVersion: version,
  releaseNotes: fc.constant([]),
  omittedReleaseCount: fc.constant(0),
  downloadPercent: fc.option(fc.integer({ min: 0, max: 100 }), { nil: null }),
  checkedAt: fc.constant(null),
  message: fc.option(fc.constant("network timeout"), { nil: null }),
  errorContext: fc.constantFrom(null, "check" as const, "download" as const, "install" as const),
  canRetry: fc.boolean(),
});

describe("the update button asks desktop.onto", () => {
  it("offers a download or an install only when the desktop would accept it", () => {
    fc.assert(
      fc.property(anyState, (state) => {
        const action = resolveDesktopUpdateButtonAction(state);
        const install = Desktop.decideInstallUpdate(state, {})._tag === "Allowed";
        const download = Desktop.decideStartDownload(state, {})._tag === "Allowed";
        expect(action === "install").toBe(install);
        expect(action === "download").toBe(!install && download);
        if (state.status === "error") expect(action).not.toBe("download");
        if (canCheckForUpdate(state)) {
          expect(Desktop.decideCheckForUpdate(state, {})._tag).toBe("Allowed");
        }
      }),
      { seed: 20261201, numRuns: 500 },
    );
  });
});
