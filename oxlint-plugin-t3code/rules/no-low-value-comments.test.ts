import { describe } from "@effect/vitest";

import { createOxlintRuleHarness } from "../test/utils.ts";

const rule = createOxlintRuleHarness("t3code/no-low-value-comments");

describe("t3code/no-low-value-comments", () => {
  rule.valid(
    "keeps aligned trailing comments on separate declarations independent",
    `
      const A = 1; // red
      const B = 2; // orange
      const C = 3; // yellow
      const D = 4; // green
      const E = 5; // blue
    `,
  );

  rule.invalid(
    "counts adjacent standalone lines at the same indentation together",
    `
      // red
      // orange
      // yellow
      // green
      // blue
    `,
  );
});
