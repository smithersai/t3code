import { assert, it } from "@effect/vitest";
import { DesktopUpdateStateSchema, type DesktopUpdateState } from "@t3tools/contracts";
import * as Desktop from "@t3tools/client-runtime/ontology/desktop";
import * as Schema from "effect/Schema";

import * as Machine from "./desktopUpdateMachine.vibe";

// Every reducer applies one action of desktop.onto. For any update state the
// action is valid in, the reducer must land in a state the lifecycle allows.
const PROPERTY = { arbitrary: { seed: 20261201, runs: 200 } } as const;
const version = Schema.String;

const lands = (
  action: Desktop.UpdateStatusAction,
  before: DesktopUpdateState,
  after: DesktopUpdateState,
) => {
  const targets = Desktop.UpdateStatusMoves(before.status)[action];
  if (targets === undefined) return;
  assert.include(targets, after.status, `${action} from ${before.status}`);
};

it.prop(
  "every reducer moves the update only along desktop.onto's lifecycle",
  { state: DesktopUpdateStateSchema, version, message: Schema.String, percent: Schema.Number },
  ({ state, version, message, percent }) => {
    const at = "2026-12-01T00:00:00.000Z";
    lands("CheckForUpdate", state, Machine.reduceDesktopUpdateStateOnCheckStart(state, at));
    lands("RecheckForUpdate", state, Machine.reduceDesktopUpdateStateOnCheckStart(state, at));
    lands(
      "FindUpdate",
      state,
      Machine.reduceDesktopUpdateStateOnUpdateAvailable(state, version, at),
    );
    lands("FindNoUpdate", state, Machine.reduceDesktopUpdateStateOnNoUpdate(state, at));
    lands("FailCheck", state, Machine.reduceDesktopUpdateStateOnCheckFailure(state, message, at));
    lands("StartDownload", state, Machine.reduceDesktopUpdateStateOnDownloadStart(state));
    lands(
      "ReportDownloadProgress",
      state,
      Machine.reduceDesktopUpdateStateOnDownloadProgress(state, percent),
    );
    lands(
      "CompleteDownload",
      state,
      Machine.reduceDesktopUpdateStateOnDownloadComplete(state, version),
    );
    lands("FailDownload", state, Machine.reduceDesktopUpdateStateOnDownloadFailure(state, message));
    lands("FailInstall", state, Machine.reduceDesktopUpdateStateOnInstallFailure(state, message));
  },
  PROPERTY,
);

it.prop(
  "the deciders admit exactly the updates the desktop guards admitted before",
  { state: DesktopUpdateStateSchema, expected: Schema.UndefinedOr(version) },
  ({ state, expected }) => {
    // A configured updater is never disabled, so the check guard only refused a download in progress.
    if (state.status !== "disabled") {
      const checks =
        Desktop.decideCheckForUpdate(state, {})._tag === "Allowed" ||
        Desktop.decideRecheckForUpdate(state, {})._tag === "Allowed";
      assert.strictEqual(checks, state.status !== "downloading");
    }
    assert.strictEqual(
      Desktop.decideStartDownload(state, {})._tag === "Allowed",
      state.status === "available",
    );
    const hasExpectedDownload =
      state.downloadedVersion !== null &&
      (expected === undefined || state.downloadedVersion === expected);
    const hasInstallableDownload =
      state.status === "downloaded" ||
      (state.status === "error" &&
        (state.errorContext === null || state.errorContext === "install"));
    assert.strictEqual(
      Desktop.decideInstallUpdate(state, { expectedVersion: expected })._tag === "Allowed",
      hasExpectedDownload && hasInstallableDownload,
    );
  },
  PROPERTY,
);
