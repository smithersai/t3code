import { expect, it } from "vite-plus/test";
import { selectCases } from "./selectCases.ts";

it("rejects an explicitly empty selection even when the suite has cases", () => {
  expect(() => selectCases([{ id: "row" }], [])).toThrow(/--case/);
});

it("treats every grouping of three --case IDs as one all-or-nothing selection", () => {
  const suite = Object.freeze([
    { id: "row-2", kind: "guard" },
    { id: "row", kind: "bad" },
    { id: "row-1", kind: "bad" },
  ]);
  const invalid = [{ id: "ROW" }, { id: "" }];
  const tokens = [...suite, ...invalid];
  const triples = tokens.flatMap((a) =>
    tokens.flatMap((b) => tokens.map((c) => [a, b, c] as const)),
  );

  for (const requested of triples) {
    const [a, b, c] = requested;
    const valid = !requested.some((token) => invalid.includes(token));
    const expected = suite.filter((fixture) => requested.includes(fixture));
    for (const flags of [
      [a.id, b.id, c.id],
      [`${a.id}, ${b.id}`, c.id],
      [a.id, `${b.id},\t${c.id}`],
      [` ${a.id}, ${b.id}, ${c.id} `],
    ]) {
      const message = JSON.stringify(flags);
      if (valid) expect(selectCases(suite, flags), message).toEqual(expected);
      else expect(() => selectCases(suite, flags), message).toThrow(/--case/);
    }
  }
});
