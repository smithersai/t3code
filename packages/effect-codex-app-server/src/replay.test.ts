import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { CodexAppServerClient } from "./client.ts";
import * as CodexError from "./errors.ts";
import * as Replay from "./replay.ts";

const replay = Effect.fn("test.replay")(function* (
  method: string,
  config: Record<string, unknown>,
) {
  return yield* CodexAppServerClient.use((client) => client.raw.request(method, {})).pipe(
    Effect.provide(
      Replay.layerReplay({
        provider: "codex",
        protocol: "codex.app-server",
        version: "test",
        scenario: "recorder config",
        metadata: { recorderThreadConfigKeys: ["recorder_only"] },
        entries: [
          { type: "expect_outbound", frame: { id: 1, method, params: { config } } },
          { type: "emit_inbound", frame: { id: 1, result: "ok" } },
        ],
      }),
    ),
  );
});

it.effect.each(["thread/start", "thread/resume", "thread/fork"])(
  "matches omitted configuration to recorder-only settings on %s",
  (method) =>
    Effect.gen(function* () {
      assert.equal(yield* replay(method, { recorder_only: true }), "ok");
      assert.equal(yield* replay(method, { mcp_servers: {}, "mcp_servers.local": {} }), "ok");
    }),
);

it.effect.each(["thread/start", "other"])(
  "retains client-owned configuration checks on %s",
  (method) =>
    Effect.gen(function* () {
      const config = method === "thread/start" ? { other: true } : { recorder_only: true };
      const failure = yield* replay(method, config).pipe(
        Effect.match({
          onFailure: (error) => error,
          onSuccess: () => assert.fail("Expected a replay mismatch"),
        }),
      );
      assert.instanceOf(failure, CodexError.CodexAppServerTransportError);
      assert.instanceOf(failure.cause, Replay.CodexAppServerReplayFrameMismatchError);
    }),
);
