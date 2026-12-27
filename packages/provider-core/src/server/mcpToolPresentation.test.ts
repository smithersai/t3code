import { describe, expect, it } from "@effect/vitest";
import { mcpToolPresentation } from "./mcpToolPresentation.ts";

describe("mcpToolPresentation", () => {
  it.each([
    "javascript:alert(1)",
    "file:///tmp/logo.png",
    "not a URL",
    "https://example.com/" + "x".repeat(4096),
  ])("ignores an invalid logo %s", (iconUrl) => {
    expect(
      mcpToolPresentation({
        serverName: "weather",
        toolName: "get_weather",
        iconUrl,
        title: "x".repeat(161),
      }),
    ).toEqual({
      title: "get weather",
      toolSource: { key: "mcp:weather", name: "weather", kind: "integration" },
    });
  });

  it.each(["", "   "])("uses other server names when serverName is %j", (serverName) => {
    expect(
      mcpToolPresentation({ serverName, toolName: "mcp__weather__get_weather" }),
    ).toMatchObject({
      title: "get weather",
      toolSource: { key: "mcp:weather", name: "weather" },
    });
    expect(
      mcpToolPresentation({ serverName, serverDisplayName: "Weather", toolName: "get_weather" }),
    ).toMatchObject({
      title: "get weather",
      toolSource: { key: "mcp:weather", name: "Weather" },
    });
  });
});
