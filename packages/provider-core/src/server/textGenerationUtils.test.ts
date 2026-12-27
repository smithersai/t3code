import { describe, expect, it } from "vite-plus/test";

import { limitSection, sanitizeCommitSubject } from "./textGenerationUtils.ts";

describe("limitSection", () => {
  it.each([
    { name: "exactly at the limit", value: "a", maxChars: 1, expected: "a" },
    {
      name: "one character over the limit",
      value: "ab",
      maxChars: 1,
      expected: "a\n\n[truncated]",
    },
  ])("handles a value $name", ({ value, maxChars, expected }) => {
    expect(limitSection(value, maxChars)).toBe(expected);
  });
});

describe("sanitizeCommitSubject", () => {
  // regression: #19181 truncation split grapheme clusters at the subject limit
  it.each([
    { name: "an emoji", prefixLength: 71, character: "🚀" },
    { name: "an accented character", prefixLength: 71, character: "e\u0301" },
    { name: "a joined emoji", prefixLength: 65, character: "👨‍👩‍👧‍👦" },
  ])("keeps $name intact at the subject limit", ({ prefixLength, character }) => {
    const prefix = "a".repeat(prefixLength);

    expect(sanitizeCommitSubject(`${prefix}${character} more`)).toBe(prefix);
  });

  it.each([
    {
      name: "selects the first line of CRLF input",
      raw: "Fix parser\r\n\r\nExplain the change",
      expected: "Fix parser",
    },
    {
      name: "removes trailing periods but keeps interior ones",
      raw: "Fix v1.2 parser...",
      expected: "Fix v1.2 parser",
    },
    {
      name: "removes a trailing period from the first CRLF line",
      raw: "Fix parser.\r\nExplain the change.",
      expected: "Fix parser",
    },
  ])("$name", ({ raw, expected }) => {
    expect(sanitizeCommitSubject(raw)).toBe(expected);
  });
});
