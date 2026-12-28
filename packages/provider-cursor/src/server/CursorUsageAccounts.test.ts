import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import type { UsageRecord } from "@t3tools/provider-core/server/usage";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as TestProviderHost from "@t3tools/provider-testing/TestProviderHost";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";

import * as CursorAccountReader from "./CursorAccountReader.ts";
import * as CursorUsageAccounts from "./CursorUsageAccounts.ts";

const KEYCHAIN_TIMEOUT = "Allow Keychain access on the Mac running T3 Code, then refresh.";

const record: UsageRecord = {
  provider: "cursor",
  timestampMs: 0,
  model: "gpt-5",
  sessionId: "conversation-1",
  totals: {
    uncachedInputTokens: 0,
    cachedInputTokens: 0,
    cacheCreationTokens: 0,
    outputTokens: 1,
    reasoningTokens: 0,
  },
  reportedCostUsd: null,
  speed: "standard",
  dedupeKey: "cursor-account:a:0:0",
};

describe("CursorUsageAccounts", () => {
  it.effect("retries a Keychain timeout on an awaited refresh but not in the background", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const workspace = yield* fileSystem.makeTempDirectoryScoped({ prefix: "cursor-usage-" });
      let reads = 0;
      const layerTest = CursorUsageAccounts.layer.pipe(
        Layer.provide(
          Layer.mergeAll(
            TestProviderHost.layer({ cwd: workspace }),
            Layer.succeed(HostProcess.Environment, { HOME: workspace }),
            Layer.succeed(HostProcess.Platform, "darwin"),
            Layer.succeed(CursorAccountReader.CursorAccountReader, {
              read: () =>
                Effect.sync(() => {
                  reads++;
                  return reads === 1
                    ? { accountKey: null, records: [], missing: false, error: KEYCHAIN_TIMEOUT }
                    : { accountKey: "a", records: [record], missing: false, error: null };
                }),
            }),
          ),
        ),
      );

      yield* Effect.gen(function* () {
        const accounts = yield* CursorUsageAccounts.CursorUsageAccounts;
        const scan = (awaitRefresh: boolean) =>
          accounts.scan({
            keychainUsageEnabled: true,
            windowStartMs: 0,
            retentionCutoffMs: 0,
            awaitRefresh,
          });

        assert.strictEqual((yield* scan(true))[0]?.message, KEYCHAIN_TIMEOUT);
        assert.strictEqual((yield* scan(false))[0]?.message, KEYCHAIN_TIMEOUT);
        assert.strictEqual(reads, 1);

        const refreshed = yield* scan(true);
        assert.strictEqual(reads, 2);
        assert.deepStrictEqual(refreshed[0]?.files?.[0]?.records, [record]);
      }).pipe(Effect.provide(layerTest));
    }).pipe(Effect.provide(NodeServices.layer)),
  );
});
