import type { AcpAdapterV2SubagentUpdate } from "@t3tools/provider-acp/server/adapter";
import type { AcpToolCallState } from "@t3tools/provider-acp/server/runtimeModel";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

const FxSubagentRequest = Schema.Union([
  Schema.Struct({
    action: Schema.Literal("run"),
    task: Schema.String,
    model: Schema.optionalKey(Schema.String),
  }),
  Schema.Struct({
    action: Schema.Literal("message"),
    agent: Schema.String,
    message: Schema.String,
    model: Schema.optionalKey(Schema.String),
  }),
]);
// fx 0.0.14 wraps the arguments in `request`; later fx sends them flat (vercel-labs/fx@df0878eb).
const decodeFxSubagentInput = Schema.decodeUnknownOption(
  Schema.Union([FxSubagentRequest, Schema.Struct({ request: FxSubagentRequest })]),
);
const decodeFxToolContent = Schema.decodeUnknownOption(
  Schema.Array(Schema.Struct({ content: Schema.Struct({ text: Schema.String }) })),
);
const decodeFxSubagentResult = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({ ok: Schema.Boolean, result: Schema.NullOr(Schema.String) }),
  ),
);
const decodeJsonString = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.String));

/**
 * fx clips every tool result to 199 bytes, so a long sub-agent reply arrives
 * as cut-off `{"ok":…,"result":"…` JSON. Keeps the readable prefix and marks the cut.
 */
function fxSubagentOutcome(
  text: string,
): { readonly ok: boolean; readonly result: string | null } | undefined {
  const whole = decodeFxSubagentResult(text);
  if (Option.isSome(whole)) return whole.value;
  // Consume whole escapes so a literal backslash followed by u survives clipping.
  const clipped = /^\{"ok":(true|false),"result":"((?:[^"\\]|\\u[0-9a-fA-F]{4}|\\[^u])*)/.exec(
    text,
  );
  if (clipped === null) return undefined;
  const prefix = decodeJsonString(`"${clipped[2] ?? ""}"`);
  const cut = text[clipped[0].length] !== '"';
  return {
    ok: clipped[1] === "true",
    result: Option.isSome(prefix) ? `${prefix.value}${cut ? "…" : ""}` : null,
  };
}

/** fx streams no child frames over ACP, so each `subagent` call becomes a child thread holding its task and reply. */
export function extractFxSubagentUpdate(
  tool: AcpToolCallState,
): AcpAdapterV2SubagentUpdate | undefined {
  if (tool.data.name !== "subagent") return undefined;
  const input = decodeFxSubagentInput(tool.data.rawInput);
  if (Option.isNone(input)) return undefined;
  const request = "request" in input.value ? input.value.request : input.value;
  const text = Option.getOrUndefined(decodeFxToolContent(tool.data.content))?.[0]?.content.text;
  const outcome = text === undefined ? undefined : fxSubagentOutcome(text);
  const status =
    tool.status === "completed"
      ? outcome?.ok === false
        ? "failed"
        : "completed"
      : tool.status === "failed"
        ? "failed"
        : "running";
  const result = outcome?.ok ? outcome.result : (outcome?.result ?? text ?? null);
  return {
    nativeTaskId: tool.toolCallId,
    childSessionId: null,
    prompt: request.action === "run" ? request.task : request.message,
    title: request.action === "message" ? request.agent : null,
    model: request.model ?? null,
    status,
    result: status === "running" ? null : result,
  };
}
