import { assert, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";
import * as Schema from "effect/Schema";

import * as AuthOntology from "./auth.onto.vibe";

// The three session verifiers of SessionStore, before auth.onto declared them,
// written out as oracles: the order of their checks is the behavior to keep.

const NOW = DateTime.makeUnsafe(Date.parse("2026-12-01T12:00:00.000Z"));
type Session = AuthOntology.AuthSession;
type Outcome = "unknown" | "revoked" | "expired" | "verified";

const sessionOf = (present: boolean, revoked: boolean, offsetMs: number): Session | undefined =>
  present
    ? ({
        sessionId: "session-1",
        expiresAt: DateTime.add(NOW, { milliseconds: offsetMs }),
        revokedAt: revoked ? DateTime.add(NOW, { milliseconds: -5_000 }) : null,
      } as unknown as Session)
    : undefined;

const expired = (session: Session) => session.expiresAt.epochMilliseconds <= NOW.epochMilliseconds;

const devBefore = (session: Session | undefined): Outcome =>
  session === undefined
    ? "unknown"
    : session.revokedAt !== null
      ? "revoked"
      : expired(session)
        ? "expired"
        : "verified";

const signedBefore = (session: Session | undefined): Outcome =>
  session === undefined ? "unknown" : session.revokedAt !== null ? "revoked" : "verified";

const webSocketBefore = (session: Session | undefined): Outcome =>
  session === undefined
    ? "unknown"
    : expired(session)
      ? "expired"
      : session.revokedAt !== null
        ? "revoked"
        : "verified";

const outcome = (
  decision: { readonly _tag: "Allowed" } | { readonly _tag: "Refused"; readonly cause: string },
): Outcome =>
  decision._tag === "Allowed"
    ? "verified"
    : decision.cause === "Missing"
      ? "unknown"
      : decision.cause === "Expired"
        ? "expired"
        : "revoked";

const CASES = {
  present: Schema.Boolean,
  revoked: Schema.Boolean,
  offsetMs: Schema.Literals([-60_000, -1, 0, 1, 60_000]),
};

it.prop(
  "each verifier refuses a session with the reason, in the order, the hand-written check gave",
  CASES,
  ({ present, revoked, offsetMs }) => {
    const session = sessionOf(present, revoked, offsetMs);
    assert.strictEqual(
      outcome(AuthOntology.decideVerifyDevSessionToken(session, { now: NOW })),
      devBefore(session),
    );
    assert.strictEqual(
      outcome(AuthOntology.decideVerifySessionToken(session, {})),
      signedBefore(session),
    );
    assert.strictEqual(
      outcome(AuthOntology.decideVerifyWebSocketToken(session, { now: NOW })),
      webSocketBefore(session),
    );
  },
  { arbitrary: { runs: 200, seed: 20261201 } },
);

it.prop(
  "a refusal of an existing session carries it, so its error can name revokedAt and expiresAt",
  CASES,
  ({ present, revoked, offsetMs }) => {
    const session = sessionOf(present, revoked, offsetMs);
    for (const decision of [
      AuthOntology.decideVerifyDevSessionToken(session, { now: NOW }),
      AuthOntology.decideVerifySessionToken(session, {}),
      AuthOntology.decideVerifyWebSocketToken(session, { now: NOW }),
    ]) {
      if (decision._tag === "Allowed") continue;
      assert.strictEqual(decision.object, session);
      assert.strictEqual("object" in decision, session !== undefined);
    }
  },
  { arbitrary: { runs: 200, seed: 20261201 } },
);
