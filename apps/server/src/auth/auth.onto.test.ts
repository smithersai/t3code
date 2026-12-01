import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { lower, Onto } from "@t3tools/onto";
import type { AuthEnvironmentScope } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schema from "effect/Schema";

import * as PairingOntology from "./auth.onto.vibe";

it.effect("auth.onto.vibe is exactly what auth.onto lowers to", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const source = yield* fs.readFileString(`${import.meta.dirname}/auth.onto`);
    const lowered = yield* lower(source);
    assert.strictEqual(
      lowered.code,
      yield* fs.readFileString(`${import.meta.dirname}/auth.onto.vibe`),
    );
  }).pipe(Effect.provide(NodeServices.layer)),
);

it("a client redeems an available link; only a user revokes one", () => {
  const names = (state: string, actor: string) =>
    Onto.validActions(PairingOntology.ontology, "PairingLink", state, actor).map(
      (action) => action.name,
    );
  assert.deepStrictEqual(names("available", "client"), ["RedeemPairingLink"]);
  assert.deepStrictEqual(names("available", "user"), ["RevokePairingLink"]);
  assert.deepStrictEqual(names("consumed", "client"), []);
  assert.deepStrictEqual(PairingOntology.clientRole.may, [
    "RedeemPairingLink",
    "RedeemSeededPairingGrant",
    "IssueSession",
    "UseSession",
  ]);
});

const NOW = DateTime.makeUnsafe(Date.parse("2026-12-01T12:00:00.000Z"));
const at = (offsetMs: number) => DateTime.add(NOW, { milliseconds: offsetMs });
const SCOPES = [
  "orchestration:read",
  "terminal:operate",
] as const satisfies ReadonlyArray<AuthEnvironmentScope>;
const scopesOf = (pick: "none" | "read" | "both") =>
  (pick === "none"
    ? []
    : pick === "read"
      ? [SCOPES[0]]
      : [...SCOPES]) as ReadonlyArray<AuthEnvironmentScope>;
type Link = Parameters<typeof PairingOntology.decideRedeemPairingLink>[0] & {};

it.prop(
  "a stored link is refused with the error the hand-written chain threw",
  {
    present: Schema.Boolean,
    revoked: Schema.Boolean,
    consumed: Schema.Boolean,
    expiresInMs: Schema.Literals([-1, 0, 1]),
    boundKey: Schema.Literals(["", "key-a"]),
    presentedKey: Schema.Literals(["", "key-a", "key-b"]),
    granted: Schema.Literals(["none", "read", "both"]),
    requested: Schema.Literals(["absent", "none", "read", "both"]),
  },
  (generated) => {
    const link = generated.present
      ? ({
          id: "link-1",
          scopes: scopesOf(generated.granted),
          proofKeyThumbprint: generated.boundKey === "" ? null : generated.boundKey,
          expiresAt: at(generated.expiresInMs),
          consumedAt: generated.consumed ? at(-10) : null,
          revokedAt: generated.revoked ? at(-10) : null,
        } as unknown as Link)
      : undefined;
    const proofKeyThumbprint = generated.presentedKey === "" ? undefined : generated.presentedKey;
    const requestedScopes =
      generated.requested === "absent" ? undefined : scopesOf(generated.requested);
    // PairingGrantStore.consume, after the UPDATE redeemed nothing, before auth.onto declared it.
    const expected =
      link === undefined
        ? "Unknown"
        : link.revokedAt !== null
          ? "Unavailable"
          : link.consumedAt !== null
            ? "Unknown"
            : DateTime.isGreaterThanOrEqualTo(NOW, link.expiresAt)
              ? "Expired"
              : link.proofKeyThumbprint !== null && link.proofKeyThumbprint !== proofKeyThumbprint
                ? "ProofKeyMismatch"
                : requestedScopes !== undefined &&
                    !requestedScopes.some((scope) => link.scopes.includes(scope))
                  ? "ScopeNotGranted"
                  : "Unavailable";
    const decision = PairingOntology.decideRedeemPairingLink(link, {
      now: NOW,
      proofKeyThumbprint,
      requestedScopes,
    });
    const got =
      decision._tag === "Allowed"
        ? "Unavailable"
        : decision.cause === "Missing"
          ? "Unknown"
          : decision.cause === "InvalidState"
            ? link !== undefined && PairingOntology.status(link) === "revoked"
              ? "Unavailable"
              : "Unknown"
            : decision.cause;
    assert.strictEqual(got, expected);
  },
  { arbitrary: { runs: 400, seed: 20261201 } },
);

type Grant = Parameters<typeof PairingOntology.decideRedeemSeededPairingGrant>[0] & {};

it.prop(
  "a seeded grant is refused exactly as the hand-written map update refused it",
  {
    expiresInMs: Schema.Literals([-1, 0, 1]),
    boundKey: Schema.Literals(["", "key-a"]),
    presentedKey: Schema.Literals(["", "key-a", "key-b"]),
    granted: Schema.Literals(["none", "read", "both"]),
    requested: Schema.Literals(["absent", "none", "read", "both"]),
  },
  (generated) => {
    const grant = {
      method: "one-time-token",
      subject: "owner",
      scopes: scopesOf(generated.granted),
      expiresAt: at(generated.expiresInMs),
      remainingUses: 1,
      ...(generated.boundKey === "" ? {} : { proofKeyThumbprint: generated.boundKey }),
    } as unknown as Grant;
    const proofKeyThumbprint = generated.presentedKey === "" ? undefined : generated.presentedKey;
    const requestedScopes =
      generated.requested === "absent" ? undefined : scopesOf(generated.requested);
    const expected = DateTime.isGreaterThanOrEqualTo(NOW, grant.expiresAt)
      ? "Expired"
      : grant.proofKeyThumbprint && grant.proofKeyThumbprint !== proofKeyThumbprint
        ? "ProofKeyMismatch"
        : requestedScopes !== undefined &&
            !requestedScopes.some((scope) => grant.scopes.includes(scope))
          ? "ScopeNotGranted"
          : "Allowed";
    const decision = PairingOntology.decideRedeemSeededPairingGrant(grant, {
      now: NOW,
      proofKeyThumbprint,
      requestedScopes,
    });
    assert.strictEqual(decision._tag === "Allowed" ? "Allowed" : decision.cause, expected);
  },
  { arbitrary: { runs: 300, seed: 20261201 } },
);

type Session = Parameters<typeof PairingOntology.decideUseSession>[0] & {};

it.prop(
  "a stored session is usable exactly when the hand-written load accepted it",
  {
    present: Schema.Boolean,
    revoked: Schema.Boolean,
    connected: Schema.Boolean,
    expiresInMs: Schema.Literals([-1, 0, 1, 60_000]),
  },
  ({ present, revoked, connected, expiresInMs }) => {
    const session = present
      ? ({
          sessionId: "session-1",
          expiresAt: at(expiresInMs),
          revokedAt: revoked ? at(-10) : null,
        } as unknown as Session)
      : undefined;
    // SessionStore.loadActiveSession, before auth.onto declared it.
    const accepted =
      session !== undefined &&
      session.revokedAt === null &&
      !(!connected && session.expiresAt.epochMilliseconds <= NOW.epochMilliseconds);
    assert.strictEqual(
      PairingOntology.decideUseSession(session, { now: NOW, connected })._tag === "Allowed",
      accepted,
    );
  },
  { arbitrary: { runs: 200, seed: 20261201 } },
);
