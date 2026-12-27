import { describe, expect, it } from "@effect/vitest";

import type { MuseItem } from "./protocol.ts";
import { museItemStatus, museToolPresentation } from "./itemPresentation.ts";

const item = (fields: Partial<MuseItem>): MuseItem => ({
  itemId: "native-item",
  kind: "toolCall",
  status: "completed",
  revision: 1,
  ...fields,
});

describe("Muse item presentation", () => {
  it("preserves an edit's file and exact old/new text for the shared diff UI", () => {
    expect(
      museToolPresentation(
        item({
          tool: "edit_file",
          args: JSON.stringify({ file_path: "src/index.ts", old_string: "old\n", new_string: "" }),
        }),
      ),
    ).toMatchObject({
      type: "file_change",
      status: "completed",
      fileName: "src/index.ts",
      oldStr: "old\n",
      newStr: "",
    });
  });

  it("preserves write content and provider-supplied patches", () => {
    expect(
      museToolPresentation(
        item({
          tool: "write_file",
          args: JSON.stringify({ path: "README.md", content: "Hello\n" }),
        }),
      ),
    ).toMatchObject({ type: "file_change", newStr: "Hello\n" });
    expect(
      museToolPresentation(
        item({
          tool: "apply_patch",
          args: JSON.stringify({ path: "README.md", patch: "@@ -1 +1 @@\n-old\n+new" }),
        }),
      ),
    ).toMatchObject({ type: "file_change", diffStr: "@@ -1 +1 @@\n-old\n+new" });
  });

  it.each(["rejected", "timedOut", "handedOff"])(
    "does not report native %s activity as successful",
    (status) => {
      const native = item({ tool: "search_files", status, fallbackText: "Native explanation" });
      expect(museItemStatus(native)).toBe("failed");
      expect(museToolPresentation(native)).toMatchObject({
        status: "failed",
        output: `Muse reported ${status}.\nNative explanation`,
      });
    },
  );

  it.each(["rejected", "timedOut", "handedOff"])(
    "keeps the native %s explanation in the failed edit detail",
    (status) => {
      for (const tool of ["edit_file", "write_file"]) {
        const edit = item({
          tool,
          status,
          args: JSON.stringify({ path: "a.ts", content: "proposed text" }),
          visibleOutput: "",
          fallbackText: "Native explanation",
        });
        expect(museToolPresentation(edit)).toMatchObject({
          type: "file_change",
          fileName: "a.ts",
          status: "failed",
          diffStr: "Native explanation",
        });
      }
    },
  );

  it("shows why a patch failed instead of presenting the proposed patch as its error", () => {
    const patch = item({
      tool: "apply_patch",
      status: "failed",
      args: JSON.stringify({ path: "a.ts", patch: "@@ -1 +1 @@\n-old\n+new" }),
      visibleOutput: "Context did not match",
      fallbackText: "Generic message",
    });
    expect(museToolPresentation(patch)).toMatchObject({
      type: "file_change",
      status: "failed",
      diffStr: "Context did not match",
    });
    expect(museToolPresentation({ ...patch, failureReason: "File changed" })).toMatchObject({
      title: "apply_patch: File changed",
      diffStr: "File changed",
    });
    expect(museToolPresentation({ ...patch, visibleOutput: "", fallbackText: "" })).toMatchObject({
      diffStr: "Muse reported failed.",
    });
  });

  it.each(["fetch_issue", "create_webhook", "browse_tasks", "web_search_history"])(
    "keeps the arguments for the unrelated %s tool",
    (tool) => {
      const input = { number: 12 };
      expect(
        museToolPresentation(
          item({ tool, args: JSON.stringify(input), visibleOutput: "Issue 12" }),
        ),
      ).toMatchObject({
        type: "dynamic_tool",
        toolName: tool,
        input,
        output: "Issue 12",
      });
    },
  );

  it.each(["fetch", "browse", "fetch_url", "browse_web", "WebFetch"])(
    "still links a page for the %s web tool",
    (tool) => {
      const url = "https://example.test/page";
      expect(
        museToolPresentation(item({ tool, args: JSON.stringify({ url }), visibleOutput: "Page" })),
      ).toMatchObject({
        type: "web_search",
        patterns: [url],
        results: [{ url, snippet: "Page" }],
      });
    },
  );

  it("lists each web search hit and links a fetched page", () => {
    const search = item({
      tool: "web_search",
      args: JSON.stringify({ query: "node lts" }),
      visibleOutput: JSON.stringify({
        query: "node lts",
        results: [
          { url: "https://nodejs.org/", title: "Node.js", snippet: "Node 24 is LTS", extra: 1 },
          { url: "", title: "", snippet: "No link" },
        ],
      }),
    });
    expect(museToolPresentation(search)).toEqual({
      status: "completed",
      title: "web_search",
      type: "web_search",
      patterns: ["node lts"],
      results: [
        { url: "https://nodejs.org/", title: "Node.js", snippet: "Node 24 is LTS" },
        { snippet: "No link" },
      ],
    });
    const fetch = item({
      tool: "web_fetch",
      args: JSON.stringify({ url: "https://nodejs.org/en/about" }),
      visibleOutput: "About Node.js",
    });
    expect(museToolPresentation(fetch)).toMatchObject({
      type: "web_search",
      results: [{ url: "https://nodejs.org/en/about", snippet: "About Node.js" }],
    });
  });
});
