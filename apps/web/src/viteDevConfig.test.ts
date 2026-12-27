// @effect-diagnostics nodeBuiltinImport:off - checks native paths used by Vite.
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { expect, it } from "vite-plus/test";

import { explicitHmrOptions, sourceAliases } from "../vite/devConfig";
import { CJK_FONT_ASSET_URLS } from "./components/files/office/fonts-cjk";

it("keeps the optional CJK font downloads out of the web build", () => {
  expect(CJK_FONT_ASSET_URLS).toBeUndefined();
});

it("resolves the CJK shim to a native path in a checkout with spaces and Unicode", () => {
  const root = NodePath.resolve("My Projects", "中文", "100% ready");
  const configUrl = NodeURL.pathToFileURL(NodePath.join(root, "vite.config.ts"));
  expect(sourceAliases(configUrl.href)["@betteroffice/fonts-cjk"]).toBe(
    NodePath.join(root, "src", "components", "files", "office", "fonts-cjk.ts"),
  );
});

it.each([undefined, "", "0.0.0.0", "::"])("uses the page origin for HMR on %j", (host) => {
  expect(explicitHmrOptions(host, 5733)).toEqual({});
});

it.each(["127.0.0.1", "localhost"])("preserves the HMR target for %s", (host) => {
  expect(explicitHmrOptions(host, 6100)).toEqual({
    hmr: { protocol: "ws", host, clientPort: 6100 },
  });
});
