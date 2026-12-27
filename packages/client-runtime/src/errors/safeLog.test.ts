import { describe, expect, it } from "vite-plus/test";

import { safeErrorLogAttributes } from "./safeLog.ts";

describe("safeErrorLogAttributes", () => {
  it("keeps correlation and stack frames without serializing messages or nested causes", () => {
    const cause = Object.assign(new Error("nested-cause-secret-sentinel"), {
      traceId: "trace-safe-123",
    });
    const error = Object.assign(new Error("outer-error-secret-sentinel", { cause }), {
      _tag: "ProjectRemovalError",
    });
    error.stack = [
      "ProjectRemovalError: outer-error-secret-sentinel",
      "    at removeProject (https://user:password@example.com/project.ts?token=secret#fragment)",
    ].join("\n");

    const attributes = safeErrorLogAttributes(error);

    expect(attributes).toMatchObject({
      errorType: "error",
      errorName: "Error",
      errorTag: "ProjectRemovalError",
      traceId: "trace-safe-123",
      stack: "    at removeProject (https://example.com/project.ts)",
    });
    const diagnosticText = Object.values(attributes).map(String).join("\n");
    expect(diagnosticText).not.toContain("outer-error-secret-sentinel");
    expect(diagnosticText).not.toContain("nested-cause-secret-sentinel");
    expect(diagnosticText).not.toContain("user:password");
    expect(diagnosticText).not.toContain("token=secret");
  });

  it("does not trust arbitrary object messages or tags", () => {
    const attributes = safeErrorLogAttributes({
      _tag: "payload-secret-sentinel",
      message: "message-secret-sentinel",
      cause: { traceId: "trace id with unsafe whitespace" },
    });

    expect(attributes).toEqual({ errorType: "object" });
  });

  it("keeps only the first 32 stack frames without counting the error header", () => {
    const frames = Array.from(
      { length: 33 },
      (_, index) => `    at f${index + 1} (a.ts:${index + 1})`,
    );
    const error = new Error("x");
    error.stack = ["Error: x", ...frames].join("\n");

    const lines = safeErrorLogAttributes(error).stack?.split("\n");

    expect(lines).toHaveLength(32);
    expect(lines?.[0]).toBe("    at f1 (a.ts:1)");
    expect(lines?.[31]).toBe("    at f32 (a.ts:32)");
    expect(lines).toEqual(frames.slice(0, 32));
  });

  it("returns the first valid trace id from a cyclic cause chain", () => {
    const outer: { traceId: string; cause?: unknown } = { traceId: "unsafe trace id" };
    const inner = { traceId: "trace-cycle-123", cause: outer };
    outer.cause = inner;

    expect(safeErrorLogAttributes(outer)).toEqual({
      errorType: "object",
      traceId: "trace-cycle-123",
    });
  });

  it("stops at a cyclic cause chain that has no valid trace id", () => {
    const outer: { cause?: unknown } = {};
    const inner = { traceId: "unsafe trace id", cause: outer };
    outer.cause = inner;

    expect(safeErrorLogAttributes(outer)).toEqual({ errorType: "object" });
  });
});
