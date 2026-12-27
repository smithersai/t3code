import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { repositoryNameFromRemoteUrl } from "./ForgejoSourceControlProvider.ts";
import { ForgejoPullRequestSchema, toForgejoChangeRequest } from "./forgejoPullRequests.ts";

const decodeForgejoPullRequest = Schema.decodeEffect(ForgejoPullRequestSchema);

it.effect("names a mounted server's heads by owner and repository, apart from forks", () =>
  Effect.gen(function* () {
    for (const owner of ["maria", "reviewer"]) {
      const changeRequest = toForgejoChangeRequest(
        yield* decodeForgejoPullRequest({
          number: 42,
          title: "Greeting",
          html_url: "https://forgejo.example/forgejo/maria/project/pulls/42",
          state: "open",
          merged: false,
          base: {
            ref: "main",
            sha: "base",
            repo: { full_name: "maria/project", owner: { login: "maria" } },
          },
          head: {
            ref: "greeting",
            sha: "head",
            repo: { full_name: `${owner}/project`, owner: { login: owner } },
          },
        }),
      );
      expect(changeRequest).toMatchObject({
        headRefName: "greeting",
        isCrossRepository: owner !== "maria",
        headRepositoryNameWithOwner: `${owner}/project`,
        headRepositoryOwnerLogin: owner,
      });
      expect(
        repositoryNameFromRemoteUrl(`https://forgejo.example/forgejo/${owner}/project.git`),
      ).toBe(`${owner}/project`);
    }
    expect(repositoryNameFromRemoteUrl("git@forgejo.example:maria/project.git")).toBe(
      "maria/project",
    );
  }),
);

it.effect("keeps the head ref and trimmed SHA when the fork was deleted", () =>
  Effect.gen(function* () {
    const changeRequest = toForgejoChangeRequest(
      yield* decodeForgejoPullRequest({
        number: 43,
        title: "Greeting",
        html_url: "https://forgejo.example/maria/project/pulls/43",
        state: "open",
        merged: false,
        base: {
          ref: "main",
          sha: "base",
          repo: { full_name: "maria/project", owner: { login: "maria" } },
        },
        head: { ref: "greeting", sha: " x ", repo: null },
      }),
    );
    expect(changeRequest).toMatchObject({
      headRefName: "greeting",
      headSha: "x",
      isCrossRepository: false,
      headRepositoryNameWithOwner: null,
      headRepositoryOwnerLogin: null,
    });
  }),
);

it.effect("prefers an explicit draft flag and falls back to a WIP title", () =>
  Effect.gen(function* () {
    const repo = { full_name: "maria/project", owner: { login: "maria" } };
    const pullRequest = {
      number: 44,
      title: "WIP: Greeting",
      html_url: "https://forgejo.example/maria/project/pulls/44",
      state: "open",
      merged: false,
      base: { ref: "main", sha: "base", repo },
      head: { ref: "greeting", sha: "head", repo },
    };
    const explicit = yield* decodeForgejoPullRequest({ ...pullRequest, draft: false });
    const omitted = yield* decodeForgejoPullRequest(pullRequest);
    const omittedWithoutPrefix = yield* decodeForgejoPullRequest({
      ...pullRequest,
      title: "Greeting",
    });

    expect(toForgejoChangeRequest(explicit).isDraft).toBe(false);
    expect(toForgejoChangeRequest(omitted).isDraft).toBe(true);
    expect(toForgejoChangeRequest(omittedWithoutPrefix).isDraft).toBe(false);
  }),
);
