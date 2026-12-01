import { assert, it } from "@effect/vitest";
import * as Desktop from "@t3tools/client-runtime/ontology/desktop";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { claimCommit, type CommitClaim } from "./DesktopRemoteUpdates.vibe";

// The commit claim the desktop made by hand before desktop.onto decided it.
function handWrittenClaim(
  prepared: Option.Option<Desktop.PreparedRemoteUpdate>,
  requestId: string,
  now: number,
): readonly [CommitClaim, Option.Option<Desktop.PreparedRemoteUpdate>] {
  if (
    Option.isNone(prepared) ||
    prepared.value.requestId !== requestId ||
    (prepared.value.status === "prepared" && prepared.value.expiresAt <= now)
  ) {
    return [{ _tag: "invalid" }, prepared];
  }
  if (prepared.value.status === "failed") {
    return [{ _tag: "failed", prepared: prepared.value }, prepared];
  }
  if (prepared.value.status === "committing") {
    return [{ _tag: "committing" }, prepared];
  }
  return [
    { _tag: "claimed", prepared: prepared.value },
    Option.some({ ...prepared.value, status: "committing" }),
  ];
}

const RequestId = Schema.Literals(["request-a", "request-b"]);
const Prepared = Schema.Struct({
  requestId: RequestId,
  downloadedVersion: Schema.Literals(["1.2.3", "1.2.4"]),
  status: Schema.Literals(["prepared", "committing", "failed"]),
  failureReason: Schema.optionalKey(Schema.String),
  expiresAt: Schema.Int,
});

it.prop(
  "a commit claims a prepared update exactly as the hand-written claim did",
  { prepared: Schema.UndefinedOr(Prepared), requestId: RequestId, now: Schema.Int },
  ({ prepared, requestId, now }) => {
    const current = Option.fromUndefinedOr(prepared);
    assert.deepStrictEqual(
      claimCommit(current, requestId, now),
      handWrittenClaim(current, requestId, now),
    );
  },
  { arbitrary: { seed: 20261201, runs: 200 } },
);

it.prop(
  "only a live prepared update can fail, and a failed one no longer blocks a new request",
  { prepared: Prepared, reason: Schema.String },
  ({ prepared, reason }) => {
    const decision = Desktop.decideFailRemoteUpdate(prepared, { reason });
    assert.strictEqual(decision._tag === "Allowed", prepared.status !== "failed");
    assert.strictEqual(
      Desktop.PreparedRemoteUpdateStatusIsTerminal(prepared.status),
      prepared.status === "failed",
    );
  },
  { arbitrary: { seed: 20261201, runs: 200 } },
);
