import { describe, expect, it } from "vite-plus/test";

import { appendAcpStderrTail, sanitizeAcpStderrExcerpt } from "./stderr.ts";

describe("AcpStderr", () => {
  it("redacts home paths, pairing URLs, and tokens from stderr excerpts", () => {
    const excerpt = sanitizeAcpStderrExcerpt(
      [
        "Invalid project config at /Users/ada/.cursor/cli.json",
        "Authorization: Bearer secret-token-value",
        "Sign in: https://accounts.google.com/o/oauth2/v2/auth?state=oauth-state-value",
        "Visit http://localhost:5733/pair#token=ABCDEF for pairing",
        "key=sk-abcdefghijklmnopqrstuv",
      ].join("\n"),
      "/home/server",
      { HOME: "/Users/ada" },
    );

    expect(excerpt).toContain("Invalid project config at ~/.cursor/cli.json");
    expect(excerpt).toContain("Bearer [redacted]");
    expect(excerpt).toContain("[pairing-url]");
    expect(excerpt).toContain("[redacted]");
    expect(excerpt).not.toContain("secret-token-value");
    expect(excerpt).not.toContain("ABCDEF");
    expect(excerpt).toContain("[sign-in-url]");
    expect(excerpt).not.toContain("oauth-state-value");
    expect(excerpt).not.toContain("sk-abcdefghijklmnopqrstuv");
  });

  it("redacts hyphenated OpenAI project keys and header credentials", () => {
    const excerpt = sanitizeAcpStderrExcerpt(
      [
        "openai=sk-proj-abcdefghijklmnopqrstuvwxyz012345",
        "svc=sk-svcacct-abcdefghijklmnopqrstuvwxyz012345",
        "anthropic=sk-ant-api03-abcdefghijklmnopqrstuvwxyz012345",
        "Authorization: Basic dXNlcjpwYXNz",
        "x-api-key: ant-api-key-value",
      ].join("\n"),
      "/Users/ada",
      {},
    );

    expect(excerpt).toContain("[redacted]");
    expect(excerpt).toContain("Authorization: Basic [redacted]");
    expect(excerpt).toContain("x-api-key: [redacted]");
    expect(excerpt).not.toContain("sk-proj-");
    expect(excerpt).not.toContain("sk-svcacct-");
    expect(excerpt).not.toContain("sk-ant-api03-");
    expect(excerpt).not.toContain("abcdefghijklmnopqrstuvwxyz012345");
    expect(excerpt).not.toContain("dXNlcjpwYXNz");
    expect(excerpt).not.toContain("ant-api-key-value");
  });

  it("redacts home directories containing regex metacharacters literally", () => {
    const excerpt = sanitizeAcpStderrExcerpt(
      [
        "Invalid config at /Users/a.d+a (work)[1]/cli.json",
        "Other config at /Users/axd+a (work)[1]/cli.json",
      ].join("\n"),
      "/Users/a.d+a (work)[1]",
      {},
    );

    expect(excerpt).toBe(
      ["Invalid config at ~/cli.json", "Other config at /Users/axd+a (work)[1]/cli.json"].join(
        "\n",
      ),
    );
  });

  it("appends stderr chunks to the current tail", () => {
    expect(appendAcpStderrTail("a", "b")).toBe("ab");
  });

  it("keeps the full stderr tail through 4,096 combined characters", () => {
    for (const combinedLength of [4_095, 4_096]) {
      const current = `x${"a".repeat(combinedLength - 2)}`;
      const result = appendAcpStderrTail(current, "b");

      expect(result).toHaveLength(combinedLength);
      expect(result).toBe(`${current}b`);
    }
  });

  it("drops the oldest character when the combined stderr tail reaches 4,097 characters", () => {
    const retained = `y${"a".repeat(4_094)}`;
    const result = appendAcpStderrTail(`x${retained}`, "b");

    expect(result).toHaveLength(4_096);
    expect(result).toBe(`${retained}b`);
  });
});
