import { assert, it } from "@effect/vitest";
import * as T3 from "@t3tools/contracts/ontology";
import * as Schema from "effect/Schema";

import { releaseRuntimeRequest, releaseSession, type ReleaseReason } from "./ProviderReleases.vibe";

const REASONS = ["idle_timeout", "runtime_error", "manual_shutdown", "server_shutdown"] as const;

// What ProviderSessionManager wrote before the deciders, kept here as the reference.
const releaseStatusFor = (reason: ReleaseReason) => (reason === "runtime_error" ? "error" : "stopped");
const releasedRuntimeRequestStatusFor = (reason: ReleaseReason) =>
  reason === "manual_shutdown" || reason === "server_shutdown" ? "cancelled" : "expired";

const session = (status: T3.ProviderSessionStatus) =>
  ({ id: "session-1", status }) as unknown as T3.ProviderSession;
const request = (status: T3.RuntimeRequestStatus) =>
  ({ id: "request-1", status }) as unknown as T3.RuntimeRequest;

// Every session state and every reason: the status written is the one the server always wrote, and the
// lifecycle allows the move exactly when it declares the failure or release from that state.
it.prop(
  "a released session is written with the status it always was, decided by the lifecycle",
  { status: Schema.Literals(T3.ProviderSessionStatusStates), reason: Schema.Literals(REASONS) },
  ({ status, reason }) => {
    const release = releaseSession(session(status), reason);
    const action = reason === "runtime_error" ? "FailProviderSession" : "ReleaseProviderSession";
    const moves: Readonly<Record<string, ReadonlyArray<string> | undefined>> =
      T3.ProviderSessionStatusMoves(status);
    const declared = (moves[action] ?? []).includes(releaseStatusFor(reason));
    return (
      release.status === releaseStatusFor(reason) &&
      release.decision.action === action &&
      (release.decision._tag === "Allowed") === declared
    );
  },
  { arbitrary: { runs: 300, seed: 20261201 } },
);

// Every request state and every reason: the same status as before; a pending request (the only kind the
// manager releases) is always cancelled or expired by a move the lifecycle declares.
it.prop(
  "a request the released session held is cancelled or expired as before, decided by the lifecycle",
  { status: Schema.Literals(T3.RuntimeRequestStatusStates), reason: Schema.Literals(REASONS) },
  ({ status, reason }) => {
    const release = releaseRuntimeRequest(request(status), reason);
    if (release.status !== releasedRuntimeRequestStatusFor(reason)) return false;
    return status !== "pending" || release.decision._tag === "Allowed";
  },
  { arbitrary: { runs: 300, seed: 20261201 } },
);

it("names the states where the lifecycle refuses a release the server still writes", () => {
  const refused = T3.ProviderSessionStatusStates.flatMap((status) =>
    REASONS.filter((reason) => releaseSession(session(status), reason).decision._tag === "Refused").map(
      (reason) => `${status}/${reason}`,
    ),
  );
  assert.deepStrictEqual(refused, [
    "stopped/idle_timeout",
    "stopped/runtime_error",
    "stopped/manual_shutdown",
    "stopped/server_shutdown",
    "error/runtime_error",
  ]);
});
