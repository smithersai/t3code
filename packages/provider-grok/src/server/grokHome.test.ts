import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as HttpClient from "effect/http/HttpClient";

import { grokUsageReader } from "./usage.ts";
import { readGrokAccount } from "./usageLimits.ts";

describe("Grok home resolution", () => {
  it.effect.each([
    { name: "the instance HOME", grokHome: undefined, directory: ".grok" },
    { name: "a tilde GROK_HOME", grokHome: "~/grok-work", directory: "grok-work" },
  ])("reads usage and account data from $name", ({ grokHome, directory }) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const home = yield* fs.makeTempDirectoryScoped({ prefix: "t3-grok-home-" });
      const root = path.join(home, directory);
      yield* fs.makeDirectory(root, { recursive: true });
      yield* fs.writeFileString(
        path.join(root, "auth.json"),
        JSON.stringify({ "https://accounts.x.ai/sign-in": { email: "dev@example.com" } }),
      );
      const environment = { HOME: home, GROK_HOME: grokHome };

      const reader = grokUsageReader;
      if (reader.kind !== "transcripts") throw new Error("Expected a transcript reader");
      const directories = yield* reader.directories({ environment } as unknown as Parameters<
        typeof reader.directories
      >[0]);
      expect(directories.map(({ dir }) => dir)).toEqual([path.join(root, "sessions")]);

      const account = yield* readGrokAccount(environment);
      expect(account.email).toBe("dev@example.com");
    }).pipe(
      Effect.scoped,
      Effect.provide(NodeServices.layer),
      Effect.provideService(
        HttpClient.HttpClient,
        HttpClient.make(() => Effect.die("No token, so no HTTP request is expected")),
      ),
    ),
  );
});
