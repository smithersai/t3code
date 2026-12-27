import { expect, it } from "@effect/vitest";

import { parsePiCompactCommand, parsePiDiscoveredCommands } from "./commands.ts";

it("trims compact instructions and accepts newline-separated instructions", () => {
  expect(parsePiCompactCommand("  /compact   keep API notes  ")).toEqual({
    customInstructions: "keep API notes",
  });
  expect(parsePiCompactCommand("/compact\nfocus on tests")).toEqual({
    customInstructions: "focus on tests",
  });
});

it("rejects near-match compact command names", () => {
  expect(parsePiCompactCommand("/compaction")).toBeNull();
  expect(parsePiCompactCommand("/compact-now")).toBeNull();
});

it("falls back from blank skill metadata and skips empty skill names", () => {
  expect(
    parsePiDiscoveredCommands({
      commands: [
        {
          name: "skill:fallback",
          source: "skill",
          path: "  /workspace/skills/fallback/SKILL.md  ",
          location: "  LOCAL  ",
          displayName: "  ",
          shortDescription: "\n",
          sourceInfo: {
            path: "  ",
            scope: "\n",
            displayName: "\t",
            shortDescription: "  ",
          },
          interface: {
            displayName: "  Fallback Skill  ",
            shortDescription: "  Use fallback metadata.  ",
          },
        },
        { name: "skill:synthetic", source: "skill" },
        { name: "skill:", source: "skill" },
      ],
    }),
  ).toEqual({
    slashCommands: [],
    skills: [
      {
        name: "fallback",
        path: "/workspace/skills/fallback/SKILL.md",
        scope: "project",
        displayName: "Fallback Skill",
        shortDescription: "Use fallback metadata.",
        enabled: true,
      },
      {
        name: "synthetic",
        path: "pi:skill:synthetic",
        enabled: true,
      },
    ],
  });
});

it("maps current Pi skill metadata to T3's user and project skill scopes", () => {
  expect(
    parsePiDiscoveredCommands({
      commands: [
        {
          name: "skill:global-review",
          description: "Review changes.",
          source: "skill",
          sourceInfo: {
            path: "/home/test/.agents/skills/global-review/SKILL.md",
            scope: "user",
          },
        },
        {
          name: "skill:project-deploy",
          description: "Deploy this project.",
          source: "skill",
          sourceInfo: {
            path: "/workspace/.agents/skills/project-deploy/SKILL.md",
            scope: "project",
          },
        },
        { name: "hello", description: "Say hello.", source: "extension" },
      ],
    }),
  ).toEqual({
    skills: [
      {
        name: "global-review",
        description: "Review changes.",
        path: "/home/test/.agents/skills/global-review/SKILL.md",
        scope: "user",
        enabled: true,
      },
      {
        name: "project-deploy",
        description: "Deploy this project.",
        path: "/workspace/.agents/skills/project-deploy/SKILL.md",
        scope: "project",
        enabled: true,
      },
    ],
    slashCommands: [{ name: "hello", description: "Say hello." }],
  });
});
