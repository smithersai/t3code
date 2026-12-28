// @effect-diagnostics nodeBuiltinImport:off - plain Node script CI runs against the built client.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeZlib from "node:zlib";

export function measureBootAssets(distDir: string, requested: string[]) {
  const files = [...new Set(requested)];
  function summarize(pattern: RegExp) {
    const assets = files
      .filter((file) => pattern.test(file))
      .map((file) => {
        const bytes = NodeFS.readFileSync(NodePath.join(distDir, file));
        return { file, rawBytes: bytes.length, gzipBytes: NodeZlib.gzipSync(bytes).length };
      });
    assets.sort((a, b) => b.rawBytes - a.rawBytes || a.file.localeCompare(b.file));
    return {
      count: assets.length,
      rawBytes: assets.reduce((sum, asset) => sum + asset.rawBytes, 0),
      gzipBytes: assets.reduce((sum, asset) => sum + asset.gzipBytes, 0),
      largest: assets.slice(0, 5),
    };
  }

  const js = summarize(/\.m?js$/i);
  if (js.count === 0) throw new Error("Boot measurement captured no JavaScript.");
  return { js, css: summarize(/\.css$/i) };
}

// Three fresh Chromium boots of the production build on 2026-12-27 requested
// 3,924,146 / 1,290,762 JS bytes and 535,261 / 72,226 CSS bytes (raw / gzip).
// Keep JS below the eager calendar baseline (3,995,703 raw / 1,312,057 gzip).
// Reproduce with the web build followed by node apps/web/scripts/verify-built-boot.ts.
const limits = {
  js: { rawBytes: 3_980_000, gzipBytes: 1_310_000 },
  css: { rawBytes: 562_000, gzipBytes: 76_000 },
};

export function assertBootBudget(assets: ReturnType<typeof measureBootAssets>) {
  const failures: string[] = [];
  for (const kind of ["js", "css"] as const) {
    for (const metric of ["rawBytes", "gzipBytes"] as const) {
      const used = assets[kind][metric];
      const limit = limits[kind][metric];
      if (used > limit) failures.push(`${kind} ${metric}: ${used} exceeds ${limit}`);
    }
  }
  if (failures.length > 0) throw new Error(`Web boot budget exceeded: ${failures.join(", ")}`);
}

// The offline smoke test includes a roughly 15 s session retry. Allow one more
// retry interval for local asset transfer, compilation, rendering and CI jitter.
export function assertBootTime(elapsedMs: number) {
  const limitMs = 30_000;
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0 || elapsedMs > limitMs) {
    throw new Error(`Web boot time outside budget: ${elapsedMs} ms (limit ${limitMs} ms)`);
  }
}
