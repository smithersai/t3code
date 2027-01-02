import type { DesktopUpdateState } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  createInitialDesktopUpdateState,
  reduceDesktopUpdateStateOnCheckFailure,
  reduceDesktopUpdateStateOnCheckStart,
  reduceDesktopUpdateStateOnDownloadComplete,
  reduceDesktopUpdateStateOnDownloadFailure,
  reduceDesktopUpdateStateOnInstallFailure,
  reduceDesktopUpdateStateOnNoUpdate,
  reduceDesktopUpdateStateOnUpdateAvailable,
} from "./updateMachine.ts";

const runtimeInfo = {
  hostArch: "x64",
  appArch: "x64",
  runningUnderArm64Translation: false,
} as const;

function makeDownloadedState(): DesktopUpdateState {
  return {
    ...createInitialDesktopUpdateState("1.0.0", runtimeInfo, "latest"),
    enabled: true,
    status: "downloaded",
    availableVersion: "1.1.0",
    downloadedVersion: "1.1.0",
    releaseNotes: [{ version: "1.1.0", items: ["fix: queued update"], totalItems: 1 }],
    omittedReleaseCount: 2,
    downloadPercent: 100,
    canRetry: true,
  };
}

describe("updateMachine", () => {
  it("preserves an already-downloaded update while checking the feed", () => {
    const downloadedState = makeDownloadedState();
    const checking = reduceDesktopUpdateStateOnCheckStart(
      downloadedState,
      "2026-03-04T00:00:00.000Z",
    );
    const failed = reduceDesktopUpdateStateOnCheckFailure(
      checking,
      "network unavailable",
      "2026-03-04T00:00:01.000Z",
    );

    expect(checking.status).toBe("checking");
    expect(checking.downloadedVersion).toBe("1.1.0");
    expect(checking.releaseNotes).toEqual(downloadedState.releaseNotes);
    expect(checking.omittedReleaseCount).toBe(2);
    expect(failed.status).toBe("downloaded");
    expect(failed.downloadedVersion).toBe("1.1.0");
    expect(failed.releaseNotes).toEqual(downloadedState.releaseNotes);
    expect(failed.omittedReleaseCount).toBe(2);
    expect(failed.message).toBeNull();
  });

  it("reuses an installer and its latest notes only if no intervening check superseded it", () => {
    const responses = ["offline", "empty", "bare", "original", "revised", "newer"] as const;
    const original = makeDownloadedState();
    const revised = {
      releaseNotes: [{ version: "1.1.0", items: ["fix: corrected notes"], totalItems: 1 }],
      omittedReleaseCount: 1,
    };
    const at = "2026-03-04T00:00:01.000Z";
    function refresh(state: DesktopUpdateState, response: (typeof responses)[number]) {
      const checking = reduceDesktopUpdateStateOnCheckStart(state, at);
      switch (response) {
        case "offline":
          return reduceDesktopUpdateStateOnCheckFailure(checking, "offline", at);
        case "empty":
          return reduceDesktopUpdateStateOnNoUpdate(checking, at);
        case "bare":
          return reduceDesktopUpdateStateOnUpdateAvailable(checking, "1.1.0", at);
        case "original":
        case "revised": {
          const notes = response === "original" ? original : revised;
          return reduceDesktopUpdateStateOnUpdateAvailable(
            checking,
            "1.1.0",
            at,
            notes.releaseNotes,
            notes.omittedReleaseCount,
          );
        }
        case "newer":
          return reduceDesktopUpdateStateOnUpdateAvailable(checking, "1.2.0", at);
      }
    }

    for (const first of responses) {
      for (const second of responses) {
        const history = [first, second];
        const state = history.reduce(refresh, makeDownloadedState());
        const reoffered = refresh(state, "bare");
        const retained = !history.includes("newer");
        const lastNotes = history.findLast((item) => item === "original" || item === "revised");
        const notes = lastNotes === "revised" ? revised : original;
        expect(reoffered, history.join(" → ")).toMatchObject({
          status: retained ? "downloaded" : "available",
          availableVersion: "1.1.0",
          downloadedVersion: retained ? "1.1.0" : null,
          downloadPercent: retained ? 100 : null,
          releaseNotes: retained ? notes.releaseNotes : [],
          omittedReleaseCount: retained ? notes.omittedReleaseCount : 0,
          canRetry: retained,
          message: null,
          errorContext: null,
        });
      }
    }
  });

  it("preserves available version on download failure for retry", () => {
    const state = reduceDesktopUpdateStateOnDownloadFailure(
      {
        ...createInitialDesktopUpdateState("1.0.0", runtimeInfo, "latest"),
        enabled: true,
        status: "downloading",
        availableVersion: "1.1.0",
        downloadPercent: 43,
      },
      "checksum mismatch",
    );

    expect(state.status).toBe("available");
    expect(state.availableVersion).toBe("1.1.0");
    expect(state.errorContext).toBe("download");
    expect(state.canRetry).toBe(true);
  });

  it("transitions to downloaded and then preserves install retry state", () => {
    const downloaded = reduceDesktopUpdateStateOnDownloadComplete(
      {
        ...createInitialDesktopUpdateState("1.0.0", runtimeInfo, "latest"),
        enabled: true,
        status: "downloading",
        availableVersion: "1.1.0",
      },
      "1.1.0",
    );
    const failedInstall = reduceDesktopUpdateStateOnInstallFailure(
      downloaded,
      "backend shutdown timed out",
    );

    expect(downloaded.status).toBe("downloaded");
    expect(downloaded.downloadedVersion).toBe("1.1.0");
    expect(failedInstall.status).toBe("downloaded");
    expect(failedInstall.errorContext).toBe("install");
    expect(failedInstall.canRetry).toBe(true);
  });

  it("clears stale available state when no update is available", () => {
    const state = reduceDesktopUpdateStateOnNoUpdate(
      {
        ...createInitialDesktopUpdateState("1.0.0", runtimeInfo, "latest"),
        enabled: true,
        status: "error",
        availableVersion: "1.1.0",
        releaseNotes: [{ version: "1.1.0", items: ["fix: stale update"], totalItems: 1 }],
        omittedReleaseCount: 2,
        message: "old failure",
        errorContext: "download",
        canRetry: true,
      },
      "2026-03-04T00:00:00.000Z",
    );

    expect(state.status).toBe("up-to-date");
    expect(state.availableVersion).toBeNull();
    expect(state.downloadedVersion).toBeNull();
    expect(state.releaseNotes).toEqual([]);
    expect(state.omittedReleaseCount).toBe(0);
    expect(state.message).toBeNull();
    expect(state.errorContext).toBeNull();
  });
});
