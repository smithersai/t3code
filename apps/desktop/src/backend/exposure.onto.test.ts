import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import { lower } from "@t3tools/onto";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schema from "effect/Schema";

import * as Exposure from "./exposure.onto.vibe";

const Mode = Schema.Literals(["local-only", "network-accessible"]);

describe("exposure.onto", () => {
  it.effect("exposure.onto.vibe is exactly what exposure.onto lowers to", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const source = yield* fs.readFileString(`${import.meta.dirname}/exposure.onto`);
      const lowered = yield* fs.readFileString(`${import.meta.dirname}/exposure.onto.vibe`);
      assert.strictEqual((yield* lower(source)).code, lowered);
    }).pipe(Effect.provide(NodeServices.layer)),
  );

  // The class of input: any current exposure, any requested mode, with or
  // without a LAN endpoint or a Tailscale address. The decider must refuse
  // exactly when the hand-written condition called the mode unavailable, and
  // Tailscale is probed exactly when it was before.
  it.prop(
    "refuses network access and probes Tailscale exactly as the hand-written conditions did",
    {
      current: Mode,
      requested: Mode,
      lanEndpointUrl: Schema.NullOr(Schema.Literal("http://192.168.1.4:3773")),
      hasTailscaleAddress: Schema.Boolean,
      tailscaleServeEnabled: Schema.Boolean,
    },
    ({ current, requested, lanEndpointUrl, hasTailscaleAddress, tailscaleServeEnabled }) => {
      const state: Exposure.DesktopServerExposure = {
        mode: current,
        endpointUrl: null,
        advertisedHost: null,
        tailscaleServeEnabled,
        tailscaleServePort: 443,
      };
      const refused =
        Exposure.decideSetExposureMode(state, {
          mode: requested,
          lanEndpointUrl,
          hasTailscaleAddress,
        })._tag === "Refused";
      assert.strictEqual(
        refused,
        requested === "network-accessible" && lanEndpointUrl === null && !hasTailscaleAddress,
      );
      assert.strictEqual(
        Exposure.probesTailscale(state),
        !(state.mode !== "network-accessible" && !state.tailscaleServeEnabled),
      );
    },
    { arbitrary: { seed: 20261201, runs: 200 } },
  );
});
