import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import { collectUint8StreamText } from "./collectStreamText.ts";

const encoder = new TextEncoder();

describe("collectUint8StreamText", () => {
  it.effect("truncates by bytes and appends an optional marker once", () =>
    Effect.gen(function* () {
      const result = yield* collectUint8StreamText({
        stream: Stream.make(encoder.encode("abcdef"), encoder.encode("ghij")),
        maxBytes: 5,
        truncatedMarker: "[truncated]",
      });

      assert.deepStrictEqual(result, {
        text: "abcde[truncated]",
        bytes: 5,
        truncated: true,
        invalidUtf8: false,
      });
    }),
  );

  it.effect("reports invalid UTF-8 separately from a literal replacement character", () =>
    Effect.gen(function* () {
      const invalid = yield* collectUint8StreamText({
        stream: Stream.make(new Uint8Array([0x66, 0x80, 0x6f])),
      });
      const literal = yield* collectUint8StreamText({
        stream: Stream.make(encoder.encode("before\uFFFDafter")),
      });

      assert.strictEqual(invalid.invalidUtf8, true);
      assert.strictEqual(invalid.text, "f\uFFFDo");
      assert.strictEqual(literal.invalidUtf8, false);
      assert.strictEqual(literal.text, "before\uFFFDafter");
    }),
  );

  it.effect("omits only incomplete trailing UTF-8 when the byte limit clips a character", () =>
    Effect.gen(function* () {
      for (const char of ["é", "€", "😃"]) {
        const bytes = encoder.encode(char);
        for (let i = 1; i < bytes.length; i++) {
          const result = yield* collectUint8StreamText({
            stream: Stream.make(encoder.encode("a"), bytes.slice(0, i), bytes.slice(i)),
            maxBytes: 1 + i,
            truncatedMarker: "…",
          });
          assert.deepStrictEqual(result, {
            text: "a…",
            bytes: 1 + i,
            truncated: true,
            invalidUtf8: false,
          });
        }
      }
    }),
  );

  it.effect("still reports invalid bytes and incomplete input at actual EOF", () =>
    Effect.gen(function* () {
      const invalid = yield* collectUint8StreamText({
        stream: Stream.make(new Uint8Array([0x80, 0x61, 0xc3, 0xa9])),
        maxBytes: 3,
      });
      assert.deepStrictEqual(invalid, {
        text: "\uFFFDa",
        bytes: 3,
        truncated: true,
        invalidUtf8: true,
      });
      const eof = yield* collectUint8StreamText({
        stream: Stream.make(new Uint8Array([0xc3])),
        maxBytes: 1,
      });
      assert.strictEqual(eof.invalidUtf8, true);
    }),
  );

  it.effect("ignores empty chunks after an exact fit", () =>
    Effect.gen(function* () {
      const result = yield* collectUint8StreamText({
        stream: Stream.make(encoder.encode("abc"), new Uint8Array(0)),
        maxBytes: 3,
        truncatedMarker: "…",
      });
      assert.deepStrictEqual(result, {
        text: "abc",
        bytes: 3,
        truncated: false,
        invalidUtf8: false,
      });
    }),
  );

  it.effect("preserves a leading BOM and a literal replacement character in a valid prefix", () =>
    Effect.gen(function* () {
      const prefix = "\uFEFF\uFFFD";
      const bytes = encoder.encode(prefix).length;
      const result = yield* collectUint8StreamText({
        stream: Stream.make(encoder.encode(prefix + "x")),
        maxBytes: bytes,
      });
      assert.deepStrictEqual(result, { text: prefix, bytes, truncated: true, invalidUtf8: false });
    }),
  );
});
