import { describe, expect, it } from "vite-plus/test";

import {
  extractXAiAcpSubagentUpdate,
  extractXAiBackgroundTaskCompletion,
} from "./xaiAcpExtension.ts";

const first = "019f44a6-4820-7402-925d-bc862ee711dd";
const second = "019f44b0-1b73-7f32-bb1b-1ff696f536e3";
const command = "call-7c835a60-7bf5-4284-a5c7-cf42a4212ece-29";

describe("Grok TaskOutput", () => {
  it.each([
    [undefined, undefined],
    ["pending", undefined],
    ["inProgress", undefined],
    ["completed", undefined],
    ["failed", "failed"],
  ] as const)(
    "resolves conflicting task signals with poll status %s",
    (pollStatus, pollFailure) => {
      const statuses = [
        [undefined, undefined],
        ["unknown", undefined],
        [" pending ", "running"],
        ["running", "running"],
        ["completed", "completed"],
        ["SUCCESS", "completed"],
        ["failed", "failed"],
        ["error", "failed"],
      ] as const;
      const exitCodes = [
        [undefined, undefined],
        [0, "completed"],
        [1, "failed"],
        [-1, "failed"],
      ] as const;
      const outputs = [
        ["", "running"],
        ["No update", "running"],
        ["Status: running", "running"],
        ["Status: failed", "failed"],
        ["Status: completed", "completed"],
        ["Status: success", "completed"],
        ["Status: completed\nExit Code: -1", "failed"],
      ] as const;

      for (const [status, taskState] of statuses) {
        for (const [exitCode, exitState] of exitCodes) {
          for (const [output, textState] of outputs) {
            const expected = pollFailure ?? taskState ?? exitState ?? textState;
            const result = { task_id: second, status, exit_code: exitCode, output };
            const poll = {
              toolCallId: "poll",
              title: "Tool",
              ...(pollStatus === undefined ? {} : { status: pollStatus }),
              data: {
                rawInput: { task_ids: [first, second] },
                rawOutput: { type: "TaskOutput", Result: result },
              },
            };
            const context = JSON.stringify(result);
            expect(extractXAiBackgroundTaskCompletion(poll), context).toEqual([
              { taskId: second, status: expected, appendOutput: output },
            ]);
            expect(extractXAiAcpSubagentUpdate(poll), context).toMatchObject({
              childSessionId: second,
              status: expected,
              result: output || null,
            });
          }
        }
      }
    },
  );

  it("prefers the nested command id over the outer id and a task header in UTF-8 output", () => {
    const body = `=== Task ${first} ===\nRésumé ✓`;
    const bytes = new TextEncoder().encode(`<subagent_meta>internal</subagent_meta>\n${body}\n`);
    const poll = {
      toolCallId: "poll",
      title: "Tool",
      status: "completed" as const,
      data: {
        rawInput: { task_ids: [first, command] },
        rawOutput: {
          type: "task_output",
          task_id: first,
          result: {
            taskId: command,
            exit_code: 0,
            output: Array.from(bytes),
          },
        },
      },
    };
    expect(extractXAiBackgroundTaskCompletion(poll)).toEqual([
      { taskId: command, status: "completed", appendOutput: body },
    ]);
    expect(extractXAiAcpSubagentUpdate(poll)).toBeUndefined();
  });

  it("uses a text header before falling back to distinct requested UUIDs across aliases", () => {
    const third = "019f44b8-8e98-7c80-a40e-df1e26a5f9e3";
    const poll = {
      toolCallId: "poll",
      title: "get_command_or_subagent_output",
      status: "completed" as const,
      data: {
        rawInput: { task_ids: [first, command, ` ${first} `, ""], task_id: second, taskId: third },
        rawOutput: { type: "Text", text: "Status: pending\n=== Output ===\nwaiting" },
      },
    };
    expect(extractXAiBackgroundTaskCompletion(poll)).toEqual([
      { taskId: first, status: "running", appendOutput: "waiting" },
      { taskId: second, status: "running", appendOutput: "waiting" },
      { taskId: third, status: "running", appendOutput: "waiting" },
    ]);

    poll.data.rawOutput.text = `=== Task ${second} ===\n${poll.data.rawOutput.text}`;
    expect(extractXAiBackgroundTaskCompletion(poll)).toEqual([
      { taskId: second, status: "running", appendOutput: "waiting" },
    ]);
    expect(extractXAiAcpSubagentUpdate(poll)).toMatchObject({
      childSessionId: second,
      result: "waiting",
    });
  });
});
