import { assert, it, vi } from "@effect/vitest";
import {
  NodeId,
  ProviderSessionId,
  RuntimeRequestId,
  ThreadId,
  type OrchestrationV2ThreadProjection,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import type * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";
import * as ProjectionStore from "./ProjectionStore.vibe";
import * as ProviderSessionManager from "./ProviderSessionManager.vibe";
import * as RuntimeRequestService from "./RuntimeRequestService.vibe";

it.effect.each(["expired", "resolved"] as const)(
  "responds only to resolved requests and preserves feedback (%s)",
  (status) => {
    const threadId = ThreadId.make("thread-runtime-request-expired");
    const providerSessionId = ProviderSessionId.make("provider-session-runtime-request-expired");
    const requestId = RuntimeRequestId.make("request-expired");
    const respondToRuntimeRequest = vi.fn(
      (_input: ProviderAdapter.ProviderAdapterV2RuntimeRequestResponseInput) => Effect.void,
    );
    const getSession = vi.fn(() =>
      Effect.succeedSome({
        respondToRuntimeRequest,
      } as never),
    );
    const projection = {
      runtimeRequests: [
        {
          id: requestId,
          nodeId: NodeId.make("node-runtime-request-expired"),
          providerTurnId: null,
          nativeRequestRef: null,
          kind: "command",
          status,
          responseCapability: {
            type: "live",
            providerSessionId,
          },
          createdAt: DateTime.makeUnsafe("2026-07-29T00:00:00.000Z"),
          resolvedAt: DateTime.makeUnsafe("2026-07-29T00:00:01.000Z"),
        },
      ],
    } as unknown as OrchestrationV2ThreadProjection;
    const layerTest = RuntimeRequestService.layer.pipe(
      Layer.provide(
        Layer.mergeAll(
          Layer.mock(ProjectionStore.ProjectionStoreV2)({
            getRuntimeRequest: (_threadId, requestId) =>
              Effect.succeed(
                projection.runtimeRequests.find((request) => request.id === requestId),
              ),
          }),
          Layer.mock(ProviderSessionManager.ProviderSessionManagerV2)({
            get: getSession,
          }),
        ),
      ),
    );

    return Effect.gen(function* () {
      const service = yield* RuntimeRequestService.RuntimeRequestServiceV2;
      const response = service.respond({
        threadId,
        providerSessionId,
        requestId,
        decision: "decline",
        feedback: "Use an explicit path.",
      });
      if (status === "resolved") {
        yield* response;
        assert.deepEqual(respondToRuntimeRequest.mock.calls, [
          [
            {
              requestId,
              decision: "decline",
              feedback: "Use an explicit path.",
            },
          ],
        ]);
        return;
      }
      const error = yield* response.pipe(Effect.flip);

      assert.equal(error.reason, "request-not-ready");
      assert.equal(
        error.message,
        `Runtime request ${requestId} on thread ${threadId} is not ready for response execution.`,
      );
      assert.isUndefined(error.cause);
      assert.equal(getSession.mock.calls.length, 0);
      assert.equal(respondToRuntimeRequest.mock.calls.length, 0);
    }).pipe(Effect.provide(layerTest));
  },
);

it.effect.each([
  { label: "missing request", request: undefined, expectedReason: "request-missing" as const },
  {
    label: "pending request",
    request: { status: "pending" as const, responseCapability: { type: "live" as const } },
    expectedReason: "request-not-ready" as const,
  },
  {
    label: "cancelled request",
    request: { status: "cancelled" as const, responseCapability: { type: "live" as const } },
    expectedReason: "request-not-ready" as const,
  },
  {
    label: "different live session",
    request: {
      status: "resolved" as const,
      responseCapability: {
        type: "live" as const,
        providerSessionId: ProviderSessionId.make("provider-session-other"),
      },
    },
    expectedReason: "request-not-resumable" as const,
  },
  {
    label: "message capability",
    request: {
      status: "resolved" as const,
      responseCapability: { type: "message" as const },
    },
    expectedReason: "request-not-resumable" as const,
  },
  {
    label: "not resumable capability",
    request: {
      status: "resolved" as const,
      responseCapability: { type: "not_resumable" as const, reason: "Interrupted." },
    },
    expectedReason: "request-not-resumable" as const,
  },
])("refuses delivery for $label", ({ request, expectedReason }) => {
  const threadId = ThreadId.make("thread-runtime-request-refusals");
  const providerSessionId = ProviderSessionId.make("provider-session-runtime-request-refusals");
  const requestId = RuntimeRequestId.make("request-refusal");
  const getSession = vi.fn(() => Effect.succeedNone);
  const stored =
    request === undefined
      ? undefined
      : {
          id: requestId,
          nodeId: NodeId.make("node-runtime-request-refusal"),
          providerTurnId: null,
          nativeRequestRef: null,
          kind: "command" as const,
          status: request.status,
          responseCapability:
            request.responseCapability.type === "live"
              ? {
                  type: "live" as const,
                  providerSessionId:
                    "providerSessionId" in request.responseCapability
                      ? request.responseCapability.providerSessionId
                      : providerSessionId,
                }
              : request.responseCapability,
          createdAt: DateTime.makeUnsafe("2026-07-29T00:00:00.000Z"),
          resolvedAt:
            request.status === "resolved" ? DateTime.makeUnsafe("2026-07-29T00:00:01.000Z") : null,
        };
  const layerTest = RuntimeRequestService.layer.pipe(
    Layer.provide(
      Layer.mergeAll(
        Layer.mock(ProjectionStore.ProjectionStoreV2)({
          getRuntimeRequest: () => Effect.succeed(stored as never),
        }),
        Layer.mock(ProviderSessionManager.ProviderSessionManagerV2)({
          get: getSession,
        }),
      ),
    ),
  );

  return Effect.gen(function* () {
    const service = yield* RuntimeRequestService.RuntimeRequestServiceV2;
    const error = yield* service
      .respond({
        threadId,
        providerSessionId,
        requestId,
        decision: "accept",
      })
      .pipe(Effect.flip);
    assert.equal(error.reason, expectedReason);
    assert.isUndefined(error.cause);
    assert.equal(getSession.mock.calls.length, 0);
  }).pipe(Effect.provide(layerTest));
});
