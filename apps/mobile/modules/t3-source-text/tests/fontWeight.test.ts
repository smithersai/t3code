import { expect, it, vi } from "vite-plus/test";

import { flattenStyles } from "../src/util";

vi.mock("react-native", () => ({
  I18nManager: { isRTL: false },
  StyleSheet: { flatten: (styles: ReadonlyArray<object>) => Object.assign({}, ...styles) },
}));

it.each([
  [400, "normal"],
  ["600", "semibold"],
  [700, "bold"],
  ["700", "bold"],
  ["bold", "bold"],
  ["condensedBold", "bold"],
  ["thin", "ultraLight"],
  ["black", "heavy"],
] as const)("maps a source run with weight %j to %s", (fontWeight, expected) => {
  expect(flattenStyles({ fontWeight: "400" }, { fontWeight }).fontWeight).toBe(expected);
});
