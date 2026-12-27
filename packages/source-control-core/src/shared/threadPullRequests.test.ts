import { assert, describe, it } from "@effect/vitest";
import type { ThreadPullRequestLink } from "@t3tools/contracts";

import { makeSourceControlDefinitionRegistry } from "./definition.ts";
import { makeThreadPullRequests } from "./threadPullRequests.ts";

const {
  resolveThreadPullRequestBadge,
  resolveThreadPullRequestChains,
  resolveThreadCurrentPullRequestLink,
} = makeThreadPullRequests(makeSourceControlDefinitionRegistry([]));

function openLink(number: number, headBranch: string, baseBranch: string): ThreadPullRequestLink {
  const linkedAt = `2026-01-0${number}T00:00:00.000Z`;
  return {
    host: "github.com",
    repository: "acme/app",
    number,
    url: `https://github.com/acme/app/pull/${number}`,
    source: "manual",
    linkedAt,
    snapshot: {
      state: "open",
      title: headBranch,
      headBranch,
      baseBranch,
      isDraft: false,
      updatedAt: linkedAt,
      syncedAt: linkedAt,
    },
    stack: null,
  };
}

describe("derived pull request stacks", () => {
  it("keeps a fork's main-to-main PR separate regardless of link order", () => {
    const feature = openLink(1, "feature", "main");
    const fork = openLink(2, "main", "main");
    for (const links of [
      [feature, fork],
      [fork, feature],
    ]) {
      assert.deepStrictEqual(
        resolveThreadPullRequestChains(links).map((chain) => chain.depths),
        [[0], [0]],
      );
      assert.deepStrictEqual(resolveThreadPullRequestBadge(links), {
        kind: "pull-request",
        others: 1,
        state: "open",
      });
      assert.strictEqual(resolveThreadCurrentPullRequestLink(links), fork);
    }
  });

  it("keeps the child on top when its base is a distinct head branch", () => {
    const parent = openLink(2, "feature", "main");
    const child = openLink(1, "follow-up", "feature");
    const links = [child, parent];
    assert.deepStrictEqual(resolveThreadPullRequestChains(links), [
      { kind: "derived", layers: [parent, child], depths: [0, 1] },
    ]);
    assert.deepStrictEqual(resolveThreadPullRequestBadge(links), {
      kind: "stack",
      layers: 2,
      state: "open",
    });
    assert.strictEqual(resolveThreadCurrentPullRequestLink(links), child);
  });
});
