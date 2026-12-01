import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import { lower } from "@t3tools/onto";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { ManagedEndpointTunnel } from "./ManagedEndpointProvider.vibe";
import * as Relay from "./relay.onto.vibe";

const PREFIX = "t3-relay-";
const CUTOFF = DateTime.makeUnsafe("2026-11-30T12:00:00.000Z");

// The reaper's condition as it was written by hand before relay.onto declared it.
function handWritten(
  tunnel: ManagedEndpointTunnel,
  status: "down" | "inactive",
  prefix: string,
  cutoff: DateTime.Utc,
): boolean {
  if (
    typeof tunnel.id !== "string" ||
    typeof tunnel.name !== "string" ||
    tunnel.status !== status ||
    !tunnel.name.startsWith(prefix) ||
    !/^[a-f0-9]{16}$/u.test(tunnel.name.slice(prefix.length))
  ) {
    return false;
  }
  const inactiveAt = status === "down" ? tunnel.connsInactiveAt : tunnel.createdAt;
  if (typeof inactiveAt !== "string") return false;
  const timestamp = DateTime.make(inactiveAt);
  return Option.isSome(timestamp) && timestamp.value.epochMilliseconds <= cutoff.epochMilliseconds;
}

const Time = Schema.NullOr(
  Schema.Literals([
    "2026-11-30T11:00:00.000Z",
    "2026-11-30T12:00:00.000Z",
    "2026-11-30T13:00:00.000Z",
    "not a date",
  ]),
);

describe("relay.onto", () => {
  it.effect("relay.onto.vibe is exactly what relay.onto lowers to", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const source = yield* fs.readFileString(`${import.meta.dirname}/relay.onto`);
      const lowered = yield* fs.readFileString(`${import.meta.dirname}/relay.onto.vibe`);
      assert.strictEqual((yield* lower(source)).code, lowered);
    }).pipe(Effect.provide(NodeServices.layer)),
  );

  // The class of input: every tunnel the list can return (isDeleted: false), any
  // listed status, owned or foreign names, idle times on both sides of the cutoff
  // and invalid ones. The decider reaps exactly the tunnels the old condition did.
  it.prop(
    "reaps exactly the tunnels the hand-written condition reaped",
    {
      id: Schema.NullOr(Schema.Literals(["tunnel-1", "tunnel-2"])),
      name: Schema.NullOr(
        Schema.Literals([
          `${PREFIX}0123456789abcdef`,
          `${PREFIX}fedcba9876543210`,
          `${PREFIX}0123456789ABCDEF`,
          "other-0123456789abcdef",
        ]),
      ),
      status: Schema.Literals(["healthy", "down", "inactive"]),
      requested: Schema.Literals(["down", "inactive"]),
      createdAt: Time,
      connsInactiveAt: Time,
    },
    ({ id, name, status, requested, createdAt, connsInactiveAt }) => {
      const tunnel: ManagedEndpointTunnel = {
        id,
        name,
        status,
        createdAt,
        connsInactiveAt,
        deletedAt: null,
      };
      const decided =
        Relay.decideReapManagedTunnel(tunnel, {
          status: requested,
          prefix: PREFIX,
          cutoffMillis: CUTOFF.epochMilliseconds,
        })._tag === "Allowed";
      assert.strictEqual(decided, handWritten(tunnel, requested, PREFIX, CUTOFF));
    },
    { arbitrary: { seed: 20261201, runs: 1000 } },
  );
});
