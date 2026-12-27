import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import {
  FilesystemBrowseError,
  FilesystemBrowseInput,
  FilesystemBrowseResult,
  FilesystemGetMetadataInput,
} from "./filesystem.ts";

const encodeBrowseError = Schema.encodeSync(FilesystemBrowseError);
const decodeBrowseError = Schema.decodeSync(FilesystemBrowseError);
const decodeBrowseInput = Schema.decodeSync(FilesystemBrowseInput);
const decodeBrowseResult = Schema.decodeSync(FilesystemBrowseResult);
const encodeBrowseResult = Schema.encodeSync(FilesystemBrowseResult);
const decodeMetadataInput = Schema.decodeSync(FilesystemGetMetadataInput);

describe("FilesystemBrowseError", () => {
  it("derives a stable message from browse context while retaining the cause", () => {
    const cause = new Error("sensitive filesystem detail");
    const error = new FilesystemBrowseError({
      cwd: "/workspace ",
      partialPath: "./src/mai ",
      failure: "read_directory_failed",
      parentPath: "/workspace/src ",
      cause,
    });

    expect(error.message).toBe("Failed to browse filesystem path './src/mai ' from '/workspace '.");
    expect(error.message).not.toContain(cause.message);
    expect(error.cause).toBe(cause);
    expect(decodeBrowseError(encodeBrowseError(error))).toMatchObject({
      cwd: "/workspace ",
      partialPath: "./src/mai ",
      parentPath: "/workspace/src ",
    });
  });

  it("decodes legacy message-only errors during rolling upgrades", () => {
    const decodeError = Schema.decodeUnknownSync(FilesystemBrowseError);
    const error = decodeError({
      _tag: "FilesystemBrowseError",
      message: "Legacy filesystem browse failure.",
    });

    expect(error.message).toBe("Legacy filesystem browse failure.");
    expect(error.partialPath).toBeUndefined();
    expect(error.failure).toBeUndefined();
  });
});

describe("filesystem paths", () => {
  it("round-trips leading and trailing whitespace in browse results", () => {
    const result = {
      parentPath: "/w ",
      entries: [{ name: " reports ", fullPath: "/w / reports " }],
    };
    expect(encodeBrowseResult(result)).toEqual(result);
    expect(decodeBrowseResult(result)).toEqual(result);
  });

  it("keeps a listing that contains a whitespace-only filename", () => {
    const result = {
      parentPath: "/w",
      entries: [
        { name: " ", fullPath: "/w/ " },
        { name: "src", fullPath: "/w/src" },
      ],
    };
    expect(decodeBrowseResult(encodeBrowseResult(result))).toEqual(result);
  });

  it("preserves whitespace in requested paths", () => {
    const browse = { partialPath: "/w/reports ", cwd: "/w " };
    const metadata = { paths: ["/w/plot.png "] };
    expect(decodeBrowseInput(browse)).toEqual(browse);
    expect(decodeMetadataInput(metadata)).toEqual(metadata);
  });

  it("accepts a long returned path as input", () => {
    const fullPath = `/${"folder/".repeat(584)}reports`;
    const result = decodeBrowseResult({
      parentPath: "/",
      entries: [{ name: "reports", fullPath }],
    });
    const path = result.entries[0]?.fullPath;
    if (!path) throw new Error("Missing browse result");
    const input = { partialPath: path, cwd: path };
    expect(decodeBrowseInput(input)).toEqual(input);
    expect(decodeMetadataInput({ paths: [path, "/w"] }).paths).toEqual([fullPath, "/w"]);
  });

  it("rejects blank and overlong requested paths", () => {
    expect(() => decodeBrowseInput({ partialPath: "  " })).toThrow();
    expect(() => decodeMetadataInput({ paths: [""] })).toThrow();
    const tooLong = "x".repeat(4_097);
    expect(() => decodeBrowseInput({ partialPath: tooLong })).toThrow();
    expect(() => decodeMetadataInput({ paths: [tooLong] })).toThrow();
  });
});
