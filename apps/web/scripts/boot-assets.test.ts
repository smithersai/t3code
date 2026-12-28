// @effect-diagnostics nodeBuiltinImport:off - checks the files read by the boot report.
import * as NodeAssert from "node:assert/strict";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeZlib from "node:zlib";
import { test } from "vite-plus/test";
import { assertBootBudget, assertBootTime, measureBootAssets } from "./boot-assets.ts";

test("counts unique requested styles and scripts with per-file gzip", (t) => {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "web-boot-"));
  t.onTestFinished(() => NodeFS.rmSync(dir, { recursive: true, force: true }));
  const app = Buffer.from("console.log('✓');");
  const chunk = Buffer.from("export {};");
  const css = Buffer.from("body {}");
  NodeFS.writeFileSync(NodePath.join(dir, "app.js"), app);
  NodeFS.writeFileSync(NodePath.join(dir, "chunk.mjs"), chunk);
  NodeFS.writeFileSync(NodePath.join(dir, "app.css"), css);
  NodeFS.writeFileSync(NodePath.join(dir, "lazy.js"), "not requested");

  const report = measureBootAssets(dir, [
    "chunk.mjs",
    "app.js",
    "app.css",
    "app.js",
    "app.css",
    "app.js.map",
    "index.html",
    "image.svg",
  ]);
  NodeAssert.equal(report.js.count, 2);
  NodeAssert.equal(report.js.rawBytes, app.length + chunk.length);
  NodeAssert.equal(
    report.js.gzipBytes,
    NodeZlib.gzipSync(app).length + NodeZlib.gzipSync(chunk).length,
  );
  NodeAssert.deepEqual(
    report.js.largest.map((asset) => asset.file),
    ["app.js", "chunk.mjs"],
  );
  NodeAssert.equal(report.css.count, 1);
  NodeAssert.equal(report.css.rawBytes, css.length);
  NodeAssert.equal(report.css.gzipBytes, NodeZlib.gzipSync(css).length);
});

test("rejects a boot measurement with no scripts", () => {
  NodeAssert.throws(() => measureBootAssets(".", ["index.html"]), /no JavaScript/);
});

test("allows the boundary and reports all over-budget metrics", () => {
  const js = { count: 1, largest: [], rawBytes: 3_980_000, gzipBytes: 1_310_000 };
  const css = { count: 1, largest: [], rawBytes: 562_000, gzipBytes: 76_000 };
  assertBootBudget({ js, css });
  NodeAssert.throws(
    () =>
      assertBootBudget({
        js: { ...js, rawBytes: js.rawBytes + 1, gzipBytes: js.gzipBytes + 1 },
        css: { ...css, rawBytes: css.rawBytes + 1, gzipBytes: css.gzipBytes + 1 },
      }),
    /js rawBytes: .*js gzipBytes: .*css rawBytes: .*css gzipBytes:/,
  );
});

test("the offline boot budget includes navigation and rejects invalid timings", () => {
  assertBootTime(30_000);
  for (const elapsed of [-1, Number.NaN, Number.POSITIVE_INFINITY, 30_001]) {
    NodeAssert.throws(() => assertBootTime(elapsed), /Web boot time outside budget/);
  }
});
