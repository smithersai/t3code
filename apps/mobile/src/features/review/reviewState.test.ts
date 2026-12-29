import { expect, it } from "vite-plus/test";

import { getCachedReviewParsedDiff } from "./reviewState";

it("refreshes a cached diff when only the last line's trailing whitespace changes", () => {
  const read = (suffix: string) =>
    getCachedReviewParsedDiff({
      threadKey: "thread",
      sectionId: "git:working-tree",
      diff: `diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-before\n+after${suffix}\n`,
    });

  const original = read("\t");
  expect(read("\t")).toBe(original);
  const refreshed = read(" ");
  if (refreshed.kind !== "files") throw new Error("Expected a structured diff");
  expect(refreshed.files[0]!.rows.at(-1)).toMatchObject({ kind: "line", content: "after " });
});
