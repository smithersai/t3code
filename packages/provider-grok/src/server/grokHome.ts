import { expandHomePath } from "@t3tools/provider-core/server/pathExpansion";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as Path from "effect/Path";

/** `GROK_HOME`, or `.grok` under the instance's own home directory. */
export const resolveGrokHome = Effect.fn("resolveGrokHome")(function* (
  environment: Readonly<Record<string, string | undefined>>,
) {
  const path = yield* Path.Path;
  const userHome =
    environment.HOME || environment.USERPROFILE || (yield* HostProcess.HomeDirectory);
  const grokHome = environment.GROK_HOME?.trim() || path.join(userHome, ".grok");
  return expandHomePath(grokHome, userHome);
});
