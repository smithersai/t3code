import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";

import {
  BitbucketPullRequestSchema,
  normalizeBitbucketPullRequestRecord,
} from "./bitbucketPullRequests.ts";

const decode = Schema.decodeUnknownSync(BitbucketPullRequestSchema);

it("identifies forks by repository while taking the head owner from its workspace", () => {
  const repositories = [
    { raw: null, owner: undefined },
    { raw: { full_name: null, workspace: { slug: "team" } }, owner: "team" },
    { raw: { full_name: "team/web" }, owner: "team" },
    { raw: { full_name: "team/web", workspace: { slug: "renamed" } }, owner: "renamed" },
    { raw: { full_name: "team/docs", workspace: null }, owner: "team" },
    { raw: { full_name: "fork/web", workspace: { slug: null } }, owner: "fork" },
  ];

  for (const head of repositories) {
    for (const base of repositories) {
      const raw = decode({
        id: 7,
        title: "Update docs",
        links: { html: { href: "https://bitbucket.org/team/web/pull-requests/7" } },
        source: { branch: { name: "docs" }, repository: head.raw },
        destination: { branch: { name: "main" }, repository: base.raw },
      });
      const record = normalizeBitbucketPullRequestRecord(raw);
      const names = new Set([head.raw?.full_name, base.raw?.full_name].filter(Boolean));

      expect(
        {
          name: record.headRepositoryNameWithOwner,
          owner: record.headRepositoryOwnerLogin,
          fork: record.isCrossRepository,
        },
        JSON.stringify({ head: head.raw, base: base.raw }),
      ).toStrictEqual({
        name: head.raw?.full_name ?? undefined,
        owner: head.owner,
        fork: names.size === 2 ? true : undefined,
      });
    }
  }
});
