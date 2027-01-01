import { assert, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import type * as RpcMessage from "effect/rpc/RpcMessage";

import { makeInMemoryStdio } from "./_internal/stdio.ts";
import { makeAcpPatchedProtocol } from "./protocol.ts";

const encoder = new TextEncoder();
const json = Schema.fromJsonString(Schema.Unknown);
const encode = Schema.encodeSync(json);
const decode = Schema.decodeSync(json);
const ids = [1, 2] as const;
type Reply = { readonly id: string | number; readonly kind: "result" | "error" | "chunk" };

const exchange = Effect.fn("exchange")(function* (replies: ReadonlyArray<Reply>) {
  const { stdio, input, output } = yield* makeInMemoryStdio();
  const transport = yield* makeAcpPatchedProtocol({ stdio, serverRequestMethods: new Set() });
  const forwarded = yield* Queue.unbounded<RpcMessage.FromServerEncoded>();
  yield* transport.clientProtocol
    .run(0, (message) => Queue.offer(forwarded, message).pipe(Effect.asVoid))
    .pipe(Effect.forkScoped);

  const requests = yield* Effect.forEach(ids, (id) =>
    Effect.gen(function* () {
      const request = yield* transport
        .request(`x/${id}`, {})
        .pipe(
          Effect.match({ onSuccess: (result) => ({ result }), onFailure: (error) => error }),
          Effect.forkScoped,
        );
      const wire = yield* Queue.take(output);
      expect(decode(wire)).toMatchObject({ id, method: `x/${id}` });
      return request;
    }),
  );

  const lines = replies.map(({ id, kind }, index) => {
    const body =
      kind === "result"
        ? { result: index }
        : kind === "chunk"
          ? { chunk: true, result: [index] }
          : { error: { code: -32602, message: "Invalid params", data: { index } } };
    return `${encode({ jsonrpc: "2.0", id, ...body })}\n`;
  });
  if (lines.length > 0) yield* Queue.offer(input, encoder.encode(lines.join("")));
  yield* Queue.end(input);

  // The terminal message follows all forwarded replies, including late duplicates.
  const messages = yield* Stream.fromQueue(forwarded).pipe(
    Stream.takeWhile((message) => message._tag !== "ClientProtocolError"),
    Stream.runCollect,
  );
  return { outcomes: yield* Effect.forEach(requests, Fiber.join), messages };
}, Effect.scoped);

it.effect("settles each extension request on its first matching reply or EOF", () =>
  Effect.gen(function* () {
    const alphabet = ids.flatMap((id): Reply[] => [
      { id, kind: "result" },
      { id, kind: "error" },
      { id, kind: "chunk" },
      { id: String(id), kind: "result" },
    ]);
    const traces = [
      [],
      ...alphabet.map((reply) => [reply]),
      ...alphabet.flatMap((a) => alphabet.map((b) => [a, b])),
    ];
    for (const replies of traces) {
      const { outcomes, messages } = yield* exchange(replies);
      const expected = ids.map((requestId) => {
        const index = replies.findIndex(({ id }) => id === requestId);
        const method = `x/${requestId}`;
        switch (replies[index]?.kind) {
          case "result":
            return { result: index };
          case "error":
            return {
              _tag: "AcpRequestError",
              method,
              requestId,
              operation: "receive-response",
              code: -32602,
              data: { index },
            };
          case "chunk":
            return {
              _tag: "AcpRequestError",
              method,
              requestId,
              operation: "receive-streaming-response",
              code: -32603,
            };
          default:
            return { _tag: "AcpInputStreamEndedError" };
        }
      });
      expect(outcomes, encode(replies)).toMatchObject(expected);
      const duplicates = replies.filter(
        ({ id }, index) =>
          typeof id === "number" && replies.findIndex((reply) => reply.id === id) < index,
      );
      expect(messages, encode(replies)).toMatchObject(
        duplicates.map(({ id, kind }) => ({
          _tag: kind === "chunk" ? "Chunk" : "Exit",
          requestId: id,
        })),
      );
    }
  }),
);

it.effect("forwards unclaimed results and chunks only for safe integer RPC ids", () =>
  Effect.gen(function* () {
    const valid = [Number.MIN_SAFE_INTEGER, -1, 0, 2 ** 30, Number.MAX_SAFE_INTEGER];
    const invalid = [Number.MIN_SAFE_INTEGER - 1, 0.5, Number.MAX_SAFE_INTEGER + 1, "0", "1"];
    const replies = [...valid, ...invalid].flatMap((id): Reply[] => [
      { id, kind: "chunk" },
      { id, kind: "result" },
    ]);
    const { outcomes, messages } = yield* exchange(replies);
    expect(outcomes).toMatchObject(ids.map(() => ({ _tag: "AcpInputStreamEndedError" })));
    assert.deepEqual(
      messages,
      valid.flatMap((requestId, index) => [
        { _tag: "Chunk", requestId, values: [index * 2] },
        { _tag: "Exit", requestId, exit: { _tag: "Success", value: index * 2 + 1 } },
      ]),
    );
  }),
);
