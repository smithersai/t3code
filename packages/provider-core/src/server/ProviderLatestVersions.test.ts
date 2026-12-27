import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { make } from "./ProviderLatestVersions.ts";

const lookup = Effect.succeed("2.0.0");

describe("ProviderLatestVersions", () => {
  it.effect("keeps the cached result across failed or interrupted refreshes", () =>
    Effect.gen(function* () {
      for (const version of ["1.0.0", null]) {
        const versions = yield* make([["pkg", version]]);
        const refresh = versions.cached("pkg", Effect.fail("offline"), { fresh: true });
        assert.strictEqual(yield* Effect.flip(refresh), "offline");
        assert.strictEqual(yield* versions.cached("pkg", lookup), version);
        yield* versions.cached("pkg", Effect.interrupt, { fresh: true }).pipe(Effect.exit);
        assert.strictEqual(yield* versions.cached("pkg", lookup), version);
        yield* versions.cached("pkg", refresh, { fresh: true }).pipe(Effect.exit);
        assert.strictEqual(yield* versions.cached("pkg", lookup), version);
      }
    }),
  );

  it.effect("does not restore a value invalidated during a failed refresh", () =>
    Effect.gen(function* () {
      const versions = yield* make([["pkg", "1.0.0"]]);
      const invalidate = versions.invalidate("pkg").pipe(Effect.andThen(Effect.fail("offline")));
      yield* versions.cached("pkg", invalidate, { fresh: true }).pipe(Effect.exit);
      assert.strictEqual(yield* versions.cached("pkg", lookup), "2.0.0");
    }),
  );

  it.effect("keeps the newer refresh when an older lookup finishes last", () =>
    Effect.gen(function* () {
      const versions = yield* make([["pkg", "1.0.0"]]);
      const newer = versions.cached("pkg", lookup, { fresh: true });
      const older = newer.pipe(Effect.as("1.1.0"));
      assert.strictEqual(yield* versions.cached("pkg", older, { fresh: true }), "1.1.0");
      assert.strictEqual(yield* versions.cached("pkg", Effect.fail("unexpected lookup")), "2.0.0");
    }),
  );

  it.effect("serves the cached version until the refresh succeeds", () =>
    Effect.gen(function* () {
      const versions = yield* make([["pkg", "1.0.0"]]);
      const read = versions.cached("pkg", Effect.fail("unexpected lookup"));
      const refresh = Effect.gen(function* () {
        assert.strictEqual(yield* read, "1.0.0");
        return "2.0.0";
      });
      yield* versions.cached("pkg", refresh, { fresh: true });
      assert.strictEqual(yield* read, "2.0.0");
    }),
  );
});
