import { describe, expect, it } from "vite-plus/test";
import { cases } from "./cases.ts";
import { selectCases } from "../shared/selectCases.ts";
import { grade, testRange } from "./grade.ts";

const source = [
  'describe("x", () => {',
  '  it("first", () => {',
  "    expect(1).toBe(1);",
  "  });",
  "",
  '  it("second", () => {});',
  "});",
].join("\n");

it("ends a quoted test's range before the next test or suite, or at EOF", () => {
  const file = [
    'it("saves twice", () => {});',
    "it('saves', () => {",
    "  save();",
    "});",
    'test.each([1, 2])("retries %i times", () => {});',
    "",
    'describe("offline", () => {',
    '  it.effect("queues", () => Effect.void);',
    "});",
  ].join("\r\n");

  expect(testRange(file, "saves")).toEqual({ start: 2, end: 4 });
  expect(testRange(file, "retries %i times")).toEqual({ start: 5, end: 6 });
  expect(testRange(file, "queues")).toEqual({ start: 8, end: 9 });
  expect(testRange(file, "save")).toBeUndefined();
});

describe("grade", () => {
  const target = { path: "a.test.ts", ...testRange(source, "first")! };
  const comment = (line: number) => ({ path: "a.test.ts", line, body: "fold it" });

  it.each([
    ["bad, comment inside the target", "bad", [comment(3)], "", true],
    ["bad, comment on the next test", "bad", [comment(6)], "", false],
    ["guard, nothing posted", "guard", [], "All clear", true],
    ["guard, surrounding whitespace", "guard", [], " \nAll clear\t", true],
    ["guard, no final reply", "guard", [], "", false],
    ["guard, wrong capitalization", "guard", [], "All Clear", false],
    ["guard, nothing posted but extra text", "guard", [], "All clear. Nice tests.", false],
    ["guard, a comment", "guard", [comment(3)], "All clear", false],
    ["guard, only unrelated comments", "guard", [comment(6), comment(7)], "All clear", false],
  ] as const)("%s", (_name, kind, comments, final, pass) => {
    expect(grade({ kind, targets: [target], comments, final }).pass).toBe(pass);
  });

  it("counts a hit on a target or the two lines above it only in the matching file", () => {
    const root = "links.test.ts";
    const nested = "web/links.test.ts";
    const regions = [
      { target: { path: root, start: 4, end: 5 }, lines: [2, 3, 4, 5] },
      { target: { path: root, start: 9, end: 9 }, lines: [7, 8, 9] },
      { target: { path: nested, start: 6, end: 7 }, lines: [4, 5, 6, 7] },
    ];
    const sites = [root, nested].flatMap((path) =>
      Array.from({ length: 10 }, (_, index) => ({ path, line: index + 1, body: "fold it" })),
    );
    const reviews = [
      [],
      ...sites.map((site) => [site]),
      ...sites.flatMap((first) => sites.map((second) => [first, second])),
    ];

    for (let mask = 0; mask < 2 ** regions.length; mask++) {
      const selected = regions.filter((_, index) => (mask & (1 << index)) !== 0);
      const targets = selected.map(({ target }) => target);
      const allowed = new Set(
        selected.flatMap(({ target, lines }) => lines.map((line) => `${target.path}:${line}`)),
      );
      for (const comments of reviews) {
        const expected = comments.some(({ path, line }) => allowed.has(`${path}:${line}`));
        const result = grade({ kind: "bad", targets, comments, final: "All clear" });
        expect(result.pass, JSON.stringify({ targets, comments })).toBe(expected);
      }
    }
  });
});

describe("test-signal --case", () => {
  it("keeps the fixture order for repeated and comma-separated selections", () => {
    const selected = selectCases(cases, ["new-table-row, clone-retry-fix", "new-table-row"]);
    expect(selected.map((entry) => entry.id)).toEqual(["clone-retry-fix", "new-table-row"]);
    expect(selectCases(cases, undefined)).toEqual(cases);
  });

  it.each(["typo", "new-table-row,typo", "new-table-row,", " "])("rejects %j", (argument) => {
    expect(() => selectCases(cases, [argument])).toThrow(/--case/);
  });
});
