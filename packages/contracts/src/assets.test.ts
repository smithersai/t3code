import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import { AssetCreateUrlResult, AssetResource } from "./assets.ts";

const encodeResource = Schema.encodeSync(AssetResource);
const decodeResource = Schema.decodeUnknownSync(AssetResource);
const decodeCreateUrlResult = Schema.decodeUnknownSync(AssetCreateUrlResult);

describe("asset paths", () => {
  it.each([
    { _tag: "workspace-file", threadId: "thread-1", path: " plot.png " },
    { _tag: "media-file", threadId: "thread-1", path: "/w/ plot.png " },
    { _tag: "draft-workspace-file", cwd: "/w ", path: " plot.png " },
  ])("preserves whitespace in $_tag paths", (resource) => {
    const decoded = decodeResource(resource);
    expect(decoded).toEqual(resource);
    expect(encodeResource(decoded)).toEqual(resource);
  });

  it("preserves whitespace in the resolved source path", () => {
    const result = { relativeUrl: "/assets/1", expiresAt: 1, sourcePath: "/w/plot.png " };
    expect(decodeCreateUrlResult(result)).toEqual(result);
  });
});
