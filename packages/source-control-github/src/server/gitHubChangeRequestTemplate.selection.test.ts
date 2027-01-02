import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { ChildProcessSpawner } from "effect/process";

import { detect } from "./gitHubChangeRequestTemplate.ts";

function detectFromTree(tree: string, blobs: ReadonlyMap<string, string>, truncated = false) {
  const result = detect("/repo", "main", ({ args }) => {
    const listing = args[0] === "ls-tree";
    const stdout = listing ? tree : blobs.get(args[2] ?? "");
    if (stdout === undefined) throw new Error(`Unexpected read: ${args.join(" ")}`);
    return Effect.succeed({
      exitCode: ChildProcessSpawner.ExitCode(0),
      stdout,
      stderr: "",
      stdoutTruncated: listing && truncated,
      stderrTruncated: false,
    });
  });
  return Effect.map(result, Option.getOrUndefined);
}

it.effect("selects a template only when the highest occupied priority has a unique winner", () =>
  Effect.gen(function* () {
    const priorities = [
      [".github/pull_request_template.md"],
      [".github/PULL_REQUEST_TEMPLATE.md"],
      ["pull_request_template.md"],
      ["PULL_REQUEST_TEMPLATE.md"],
      ["docs/pull_request_template.md"],
      ["docs/PULL_REQUEST_TEMPLATE.md"],
      [".github/PULL_REQUEST_TEMPLATE/a.md", ".github/PULL_REQUEST_TEMPLATE/b.MD"],
      ["PULL_REQUEST_TEMPLATE/a.md", "PULL_REQUEST_TEMPLATE/b.MD"],
      ["docs/PULL_REQUEST_TEMPLATE/a.md", "docs/PULL_REQUEST_TEMPLATE/b.MD"],
    ];
    const paths = priorities.flat().sort();
    const files = paths.map((path, index) => ({ path, id: String(index + 1).padStart(40, "0") }));
    const tree = files.map(({ id, path }) => `100644 blob ${id}\t${path}\0`).join("");

    for (let mask = 0; mask < 2 ** files.length; mask++) {
      const filled = new Set(paths.filter((_, index) => mask & (1 << index)));
      const blobs = new Map(
        files.map(({ id, path }) => [id, filled.has(path) ? ` ${path}\n` : " \n"]),
      );
      const winners = priorities
        .map((tier) => tier.filter((path) => filled.has(path)))
        .find((tier) => tier.length > 0);
      const expected = winners?.length === 1 ? winners[0] : undefined;
      assert.strictEqual(yield* detectFromTree(tree, blobs), expected, [...filled].join(", "));
    }
  }),
);

it.effect(
  "ignores incomplete listings and reads only direct Markdown blobs from a template directory",
  () =>
    Effect.gen(function* () {
      const directory = ".github/PULL_REQUEST_TEMPLATE";
      const ignored = "a".repeat(40);
      const valid = "b".repeat(64);
      const tree = [
        `100644 blob ${ignored}\t${directory}/nested/a.md`,
        `100644 blob ${ignored}\t${directory}/notes.md.txt`,
        `100644 blob ${"c".repeat(39)}\t${directory}/short.md`,
        `100644 blob ${"d".repeat(65)}\t${directory}/long.md`,
        `100755 blob ${valid}\t${directory}/release\tnotes.Md`,
        "",
      ].join("\0");
      assert.isUndefined(yield* detectFromTree(tree, new Map(), true));
      assert.strictEqual(
        yield* detectFromTree(tree, new Map([[valid, "## Release"]])),
        "## Release",
      );
    }),
);
