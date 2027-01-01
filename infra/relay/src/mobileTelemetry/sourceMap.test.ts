import { describe, expect, it } from "@effect/vitest";

import { decodeSourceMap, symbolicateStack, type CompactSourceMap } from "./sourceMap.ts";

// Real `hermesc -O -output-source-map` output and the stack its VM printed: a frame's column is the
// map's 0-based generated column. In `t.js`, alpha throws at 2:18, beta calls it at 5:19, gamma calls
// beta at 8:13, and the top level calls gamma at 10:6.
const HERMES_MAP = {
  version: 3,
  sources: ["t.js"],
  mappings:
    "AAAA,iBAAA,OAAA,MAAA,KAAA,MAAA,KAAA,MASA,OAAK,IAAE,EATP,EACY,MAAK,KAAA,WAAA,IAAA,IAAf,EAEF,EACa,OAAK,OAAT,IAAP,EAEF,AACE,EAAM,OAAI,IAAI,EAAE,IAAY,MAAO,OAAF,KAAW,EAC9C;",
  x_hermes_function_offsets: { "0": [0, 65, 99, 121] },
};
const HERMES_STACK = [
  "Error: boom",
  "    at alpha (address at t.hbc:1:89)",
  "    at beta (address at t.hbc:1:108)",
  "    at gamma (address at t.hbc:1:130)",
  "    at global (address at t.hbc:1:59)",
].join("\n");

const origin = { source: 0, line: 0, column: 0 };
type Segment = { column: number; position: typeof origin | null };

function encodeLines(lines: Segment[][]) {
  // The only original-coordinate deltas in this domain are -1, 0 and +1.
  const delta = (value: number) => ["D", "A", "C"][value + 1]!;
  let previous = origin;
  return lines
    .map((line) => {
      let previousColumn = 0;
      return line
        .map(({ column, position }) => {
          const generated = "ACEG"[column - previousColumn]!;
          previousColumn = column;
          if (!position) return generated;
          const fields =
            delta(position.source - previous.source) +
            delta(position.line - previous.line) +
            delta(position.column - previous.column);
          previous = position;
          return generated + fields;
        })
        .join(",");
    })
    .join(";");
}

describe("symbolicateStack", () => {
  it("rewrites Hermes bundle frames to their original locations and keeps the rest", () => {
    const map = decodeSourceMap(HERMES_MAP) as CompactSourceMap;
    const result = symbolicateStack(
      `${HERMES_STACK}\n    at apply (native)\n    at tryCallOne (address at InternalBytecode.js:1:89)`,
      map,
      Number.POSITIVE_INFINITY,
    );
    expect(result).toEqual({
      stack: [
        "Error: boom",
        "    at alpha (t.js:2:18)",
        "    at beta (t.js:5:19)",
        "    at gamma (t.js:8:13)",
        "    at global (t.js:10:6)",
        "    at apply (native)",
        "    at tryCallOne (address at InternalBytecode.js:1:89)",
      ].join("\n"),
      bundleFrames: 4,
      mappedFrames: 4,
      growth: -50,
    });
  });

  it("matches linear lookup for all pairs of lines with up to two segments at columns 1 or 3", () => {
    const sources = ["a.ts", "b.ts"];
    const positions = [
      null,
      origin,
      { ...origin, source: 1 },
      { ...origin, line: 1 },
      { ...origin, column: 1 },
    ];
    const segments = [1, 3].flatMap((column) =>
      positions.map((position) => ({ column, position })),
    );
    const lines = [
      [],
      ...segments.map((segment) => [segment]),
      ...segments.flatMap((a) => segments.filter((b) => a.column <= b.column).map((b) => [a, b])),
    ];
    // Each outer line has 1 empty, 10 single and 75 ordered two-segment possibilities.
    expect.assertions(86 ** 2);
    const probes = [1, 2, 3].flatMap((line) =>
      [0, 1, 2, 3, 4].map((column) => ({
        line,
        column,
        frame: `at f (address at app.hbc:${line}:${column})`,
      })),
    );
    const stack = probes.map(({ frame }) => frame).join("\n");
    for (const first of lines) {
      for (const last of lines) {
        const model = [first, [], last];
        const mappings = encodeLines(model);
        const map = decodeSourceMap({ version: 3, sources, mappings });
        if (typeof map === "string") throw new Error(`${map}: ${mappings}`);

        let mappedFrames = 0;
        const expected = probes
          .map(({ line, column, frame }) => {
            const row = model[line - 1]!;
            const hit =
              row.find((s) => s.column === column) ?? row.findLast((s) => s.column < column);
            if (!hit?.position) return frame;
            mappedFrames += 1;
            const pos = hit.position;
            return `at f (${sources[pos.source]}:${pos.line + 1}:${pos.column + 1})`;
          })
          .join("\n");
        expect(symbolicateStack(stack, map, Number.POSITIVE_INFINITY), mappings).toEqual({
          stack: expected,
          bundleFrames: probes.length,
          mappedFrames,
          growth: expected.length - stack.length,
        });
      }
    }
  });

  it("accepts an exact growth budget and leaves even shorter frames alone after overflow", () => {
    const map = decodeSourceMap({
      version: 3,
      sourceRoot: "src/$&/",
      sources: ["components/Details.tsx", "x"],
      mappings: "AAAAA,CCAA",
      names: ["render"],
    }) as CompactSourceMap;
    const long = "at render (address at b:1:0)";
    const short = "at main (address at b:1:1)";
    const rewritten = "at render (src/$&/components/Details.tsx:1:1)";
    const shortened = "at main (src/$&/x:1:1)";
    const growth = rewritten.length - long.length;
    const stack = [long, long, short].join("\n");
    expect(symbolicateStack(stack, map, growth)).toEqual({
      stack: [rewritten, long, short].join("\n"),
      bundleFrames: 3,
      mappedFrames: 1,
      growth,
    });
    expect(symbolicateStack(stack, map, growth - 1)).toEqual({
      stack,
      bundleFrames: 3,
      mappedFrames: 0,
      growth: 0,
    });
    const netGrowth = growth + shortened.length - short.length;
    expect(symbolicateStack(`${short}\n${long}`, map, netGrowth)).toEqual({
      stack: `${shortened}\n${rewritten}`,
      bundleFrames: 2,
      mappedFrames: 2,
      growth: netGrowth,
    });
  });
});

describe("decodeSourceMap", () => {
  it.each(["AA", "AAA", "AAAAAA", "AA!A", "AAAé", "AAAg", "AAAg,C", "AAAg;C"])(
    "rejects the entire map when a later segment is malformed (%s)",
    (tail) => {
      expect(decodeSourceMap({ version: 3, sources: ["a.ts"], mappings: `AAAA,${tail}` })).toBe(
        "invalid",
      );
    },
  );

  it("charges the 32 MiB limit for retained segments and each rooted source path", () => {
    // Each rooted path costs 16 KiB including 32 bytes of overhead. Shortening one by
    // 12 characters leaves exactly 24 bytes for two line offsets and one segment.
    const sources = Array<string>(2_048).fill("a".repeat(8_172));
    sources[0] = sources[0]!.slice(12);
    const decode = (mappings: string) =>
      decodeSourceMap({ version: 3, sourceRoot: "src", sources, mappings });
    const compacted = decode("AAAA,EAAA");
    if (typeof compacted === "string") throw new Error(compacted);
    expect(compacted.generatedColumns).toEqual(new Int32Array([0]));
    expect(decode("AAAA,EAAC")).toBe("too_large");
  });

  it("fits a map as large as our iOS release map, read from an OTA bundle's path", () => {
    // 2.1M segments, every other one repeating its predecessor's position, like Hermes output.
    const mappings = `AAAA,${"CAAC,CAAA,".repeat(1_050_000)}CAAC`;
    const map = decodeSourceMap({ version: 3, sources: ["src/App.tsx"], mappings });
    const frame =
      "    at render (address at /var/mobile/Containers/Data/Application/A1/Library/" +
      "Application Support/.expo-internal/bundle:1:4)";
    expect(symbolicateStack(frame, map as CompactSourceMap, Number.POSITIVE_INFINITY).stack).toBe(
      "    at render (src/App.tsx:1:3)",
    );
  });
});
