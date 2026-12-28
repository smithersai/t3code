import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Layer from "effect/Layer";

import * as CursorAccountReader from "./CursorAccountReader.ts";
import * as CursorKeychain from "./CursorKeychain.ts";

const tokenFor = (subject: string) =>
  `header.${Buffer.from(JSON.stringify({ sub: subject })).toString("base64url")}.signature`;

describe("CursorAccountReader", () => {
  it.effect("reads the Keychain again after Cursor rejects the cached token", () => {
    const oldToken = tokenFor("auth|old");
    const newToken = tokenFor("auth|new");
    let stored = oldToken;
    let keychainReads = 0;
    const keychain = CursorKeychain.make(
      Effect.sync(() => {
        keychainReads++;
        return stored;
      }),
    );
    const httpClient = HttpClient.make((request) =>
      Effect.sync(() => {
        const cookie = decodeURIComponent(new Headers(request.headers).get("cookie") ?? "");
        return HttpClientResponse.fromWeb(
          request,
          cookie.endsWith(`::${oldToken}`)
            ? new Response(null, { status: 401 })
            : Response.json({ totalUsageEventsCount: 0 }),
        );
      }),
    );
    const layerTest = CursorAccountReader.layer.pipe(
      Layer.provide(Layer.succeed(CursorKeychain.CursorKeychain, keychain)),
      Layer.provide(Layer.succeed(HttpClient.HttpClient, httpClient)),
      Layer.provide(NodeServices.layer),
    );

    return Effect.gen(function* () {
      const reader = yield* CursorAccountReader.CursorAccountReader;
      const read = reader.read({ kind: "keychain" }, 0, 1);

      const rejected = yield* read;
      assert.strictEqual(rejected.error, "Sign in to Cursor again to read account usage.");

      stored = newToken;
      const accepted = yield* read;
      assert.isNull(accepted.error);
      yield* read;
      assert.strictEqual(keychainReads, 2);
    }).pipe(Effect.provide(layerTest));
  });
});
