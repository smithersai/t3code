import { recognizeRemoteWith } from "@t3tools/source-control-core/shared/definition";
import { describe, expect, it } from "vite-plus/test";

import { definition } from "./definition.ts";

const parse = (url: string) => definition.parseChangeRequestUrl(new URL(url));

describe("Bitbucket change request URLs", () => {
  it("reads a pull request on Bitbucket hosts", () => {
    expect(parse("https://bitbucket.org/workspace/repo/pull-requests/5/diff")).toEqual({
      host: "bitbucket.org",
      repository: "workspace/repo",
      number: 5,
      repositoryUrl: "https://bitbucket.org/workspace/repo",
    });
    expect(parse("https://code.bitbucket.example.test/team/repo/pull-requests/6")).toMatchObject({
      host: "code.bitbucket.example.test",
      number: 6,
    });
  });

  it("leaves other hosts alone", () => {
    expect(parse("https://scm.example.test/workspace/repo/pull-requests/5")).toBeNull();
  });

  it("leaves hosts that only resemble bitbucket.org alone", () => {
    expect(parse("https://notbitbucket.org/w/r/pull-requests/1")).toBeNull();
  });

  it.each([
    ["a nonnumeric ID", "/w/r/pull-requests/abc"],
    ["a nonnumeric suffix on the ID", "/w/r/pull-requests/1x"],
    ["a missing ID", "/w/r/pull-requests"],
    ["a missing ID after a trailing slash", "/w/r/pull-requests/"],
    ["an extra leading path segment", "/extra/w/r/pull-requests/1"],
  ])("rejects a pull request path with %s", (_label, pathname) => {
    expect(parse(`https://bitbucket.org${pathname}`)).toBeNull();
  });

  it("builds pull request URLs below the repository", () => {
    expect(
      definition.changeRequestUrl({ host: "bitbucket.org", repository: "w/repo", number: 5 }),
    ).toBe("https://bitbucket.org/w/repo/pull-requests/5");
    expect(
      definition.changeRequestUrl({
        host: "bitbucket.org",
        repository: "w/repo",
        number: 5,
        webUrl: "https://bitbucket.org/w/repo",
      }),
    ).toBe("https://bitbucket.org/w/repo/pull-requests/5");
  });
});

describe("Bitbucket checkout commands", () => {
  type CheckoutInput = Parameters<typeof definition.checkoutCommand>[0];
  const checkout = (headBranch: string, headRepositoryNameWithOwner: string) => {
    const input: Pick<CheckoutInput, "number" | "headBranch" | "headRepositoryNameWithOwner"> = {
      number: 42,
      headBranch,
      headRepositoryNameWithOwner,
    };
    return definition.checkoutCommand(input as CheckoutInput);
  };

  it("clones the head branch of the head repository", () => {
    expect(checkout("feature/source-control", "octocat/t3code")).toBe(
      "git clone --single-branch --branch feature/source-control https://bitbucket.org/octocat/t3code.git t3code-pr-42",
    );
  });

  it.each(["feature;id", "a$(id)"])("offers no command for the unsafe branch %s", (headBranch) => {
    expect(checkout(headBranch, "octocat/t3code")).toBeNull();
  });

  it.each(["", "t3code", "octocat/t3code/extra"])(
    "offers no command for the head repository '%s'",
    (headRepositoryNameWithOwner) => {
      expect(checkout("feature/source-control", headRepositoryNameWithOwner)).toBeNull();
    },
  );
});

describe("Bitbucket remotes", () => {
  const recognize = (url: string) => recognizeRemoteWith(definition, url);

  it("recognises bitbucket.org and hosts with a bitbucket label", () => {
    expect(recognize("git@bitbucket.org:workspace/repo.git")).toEqual({
      kind: "bitbucket",
      name: "Bitbucket",
      baseUrl: "https://bitbucket.org",
    });
    expect(recognize("https://bitbucket.example.com/workspace/repo.git")?.name).toBe(
      "Bitbucket Self-Hosted",
    );
    expect(recognize("https://notbitbucket.example.com/workspace/repo.git")).toBeNull();
  });
});
