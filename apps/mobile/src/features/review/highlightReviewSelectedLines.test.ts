import { expect, it, vi } from "vite-plus/test";

import { highlightReviewSelectedLines } from "./highlightReviewSelectedLines";
import { buildReviewParsedDiff } from "./reviewModel";

vi.mock("expo", () => ({ requireOptionalNativeModule: () => null }));

it.each([
  ["e\u0301", "e\u0300"],
  ["1️⃣", "2️⃣"],
])("keeps whole word edits beside a partial grapheme change from %s to %s", (from, to) => {
  const before = `before, ${from}`;
  const after = `after, ${to}`;
  const parsed = buildReviewParsedDiff(
    `diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -5 +5 @@\n-${before}\n+${after}\n`,
    "selection",
  );
  if (parsed.kind !== "files") throw new Error("Expected a structured diff");

  const file = parsed.files[0]!;
  const lines = file.rows.filter((row) => row.kind === "line");
  const tokens = highlightReviewSelectedLines({ filePath: file.path, lines, theme: "dark" });
  const rows = lines.map((line) => tokens[line.id]!);
  expect(rows.map((row) => row.map((token) => token.content).join(""))).toEqual([before, after]);
  expect(
    rows.map((row) => row.filter((token) => token.diffHighlight).map((token) => token.content)),
  ).toEqual([["before"], ["after"]]);
});
