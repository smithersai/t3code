import { describe, expect, it } from "vite-plus/test";

import { extractFxSubagentUpdate } from "./subagent.ts";

function reply(text: string, status: "completed" | "inProgress" | "failed" = "completed") {
  return extractFxSubagentUpdate({
    toolCallId: "child",
    status,
    data: {
      name: "subagent",
      rawInput: { action: "run", task: "Summarize" },
      content: [{ content: { text } }],
    },
  });
}

describe("fx subagent replies", () => {
  it.each(["u", "ud", "u12", "uabc", "u1234"])("keeps an escaped backslash before %s", (tail) => {
    const prefix = "See C:\\" + tail;
    const clipped = JSON.stringify({ ok: true, result: prefix }).slice(0, -2);
    expect(reply(clipped)?.result).toBe(prefix + "…");
  });

  it.each(["\\", "\\u", "\\u1", "\\u12", "\\u123"])("omits an incomplete escape %s", (last) => {
    expect(reply('{"ok":true,"result":"line\\nnext' + last)?.result).toBe("line\nnext…");
  });

  it("decodes complete escapes and distinguishes a missing brace from a clipped string", () => {
    expect(reply('{"ok":true,"result":"\\u263a"')?.result).toBe("☺");
    expect(reply('{"ok":true,"result":"\\u263a')?.result).toBe("☺…");
  });

  it("keeps a successful null and preserves plain text and failure diagnostics", () => {
    expect(reply('{"ok":true,"result":null}')).toMatchObject({ status: "completed", result: null });
    expect(reply('{"ok":true,"result":"done"}')?.result).toBe("done");
    expect(reply("done")?.result).toBe("done");
    const diagnostic = '{"ok":false,"result":null,"error":"interrupted"}';
    expect(reply(diagnostic)).toMatchObject({ status: "failed", result: diagnostic });
    expect(reply("wait", "inProgress")?.result).toBeNull();
  });
});
