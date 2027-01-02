import { describe, expect, it } from "vite-plus/test";

import { gitHubReferenceAutolinks } from "./referenceAutolinks.ts";

const repositoryUrl = "https://github.com/team/repo";
const linked = (text: string) =>
  gitHubReferenceAutolinks(text, repositoryUrl).map(({ label, url, kind }) => [label, url, kind]);

describe("gitHubReferenceAutolinks", () => {
  it("links references, cross-repository references, commits and mentions", () => {
    expect(
      linked(
        "Closes #123, fixes other/project#9; other#4 @julius @team/mobile abc1234 other/project@abcdef1",
      ),
    ).toEqual([
      ["#123", "https://github.com/team/repo/issues/123", "reference"],
      ["other/project#9", "https://github.com/other/project/issues/9", "reference"],
      ["other#4", "https://github.com/other/repo/issues/4", "reference"],
      ["@julius", "https://github.com/julius", "mention"],
      ["@team/mobile", "https://github.com/orgs/team/teams/mobile", "mention"],
      ["abc1234", "https://github.com/team/repo/commit/abc1234", "commit"],
      ["other/project@abcdef1", "https://github.com/other/project/commit/abcdef1", "commit"],
    ]);
  });

  it("shows a full SHA by its first seven characters", () => {
    const sha = "0123456789abcdef0123456789abcdef01234567";
    expect(linked(`Reverts ${sha}.`)).toEqual([
      ["0123456", `https://github.com/team/repo/commit/${sha}`, "commit"],
    ]);
  });

  it.each([
    ["", "team/repo"],
    ["fork@", "fork/repo"],
    ["org/other.repo@", "org/other.repo"],
  ] as const)(
    "requires 7–40 hex characters including a letter for commits prefixed with '%s'",
    (prefix, repo) => {
      for (let length = 6; length <= 41; length++) {
        const digits = "0".repeat(length);
        for (let position = 0; position <= length; position++) {
          const hasLetter = position < length;
          const sha = hasLetter
            ? `${digits.slice(0, position)}F${digits.slice(position + 1)}`
            : digits;
          const token = prefix + sha;
          const links = gitHubReferenceAutolinks(`🚀 (${token})`, repositoryUrl);
          if (!hasLetter || length < 7 || length > 40) {
            expect(links, token).toEqual([]);
          } else {
            expect(links, token).toEqual([
              {
                index: "🚀 (".length,
                text: token,
                label: prefix + sha.slice(0, 7),
                url: `https://github.com/${repo}/commit/${sha}`,
                kind: "commit",
              },
            ]);
          }
        }
      }
    },
  );

  it("keeps original text offsets after ignored tokens and shortened commit labels", () => {
    const text = "📌 #9 #0 #01 abcdef12g abcdef123456 @team/web-ui #9";
    expect(
      gitHubReferenceAutolinks(text, repositoryUrl).map((link) => [
        link.index,
        link.text,
        link.label,
      ]),
    ).toEqual([
      [text.indexOf("#9"), "#9", "#9"],
      [text.indexOf("abcdef123456"), "abcdef123456", "abcdef1"],
      [text.indexOf("@team"), "@team/web-ui", "@team/web-ui"],
      [text.lastIndexOf("#9"), "#9", "#9"],
    ]);
  });

  it("leaves URLs, escapes, emails, words and plain numbers alone", () => {
    expect(linked("https://example.com/#123 user@example.com \\#123 1234567 issue#x a#1b")).toEqual(
      [],
    );
  });

  it("scans long runs of periods and dashes in linear time", () => {
    expect(linked(`${".".repeat(50_000)} ${".-".repeat(25_000)} #1`)).toEqual([
      ["#1", "https://github.com/team/repo/issues/1", "reference"],
    ]);
  });

  it("links references that follow punctuation", () => {
    expect(linked("(#5), owner.name/repo-x#3")).toEqual([
      ["#5", "https://github.com/team/repo/issues/5", "reference"],
      ["owner.name/repo-x#3", "https://github.com/owner.name/repo-x/issues/3", "reference"],
    ]);
  });

  it("links against the repository's own host", () => {
    expect(
      gitHubReferenceAutolinks("See #5", "https://ghe.example.com/acme/web").map(({ url }) => url),
    ).toEqual(["https://ghe.example.com/acme/web/issues/5"]);
  });

  it("leaves even qualified references alone without an HTTP repository base", () => {
    for (const base of ["team/repo", "https://github.com/team/", "ssh://github.com/team/repo"]) {
      expect(
        gitHubReferenceAutolinks("#5 org/project#2 org/project@123abc4 @user", base),
        base,
      ).toEqual([]);
    }
  });
});
