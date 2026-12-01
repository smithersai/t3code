import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { lower, Onto } from "@t3tools/onto";
import type { EnvironmentId } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schema from "effect/Schema";

import * as PeerOntology from "./peer.onto.vibe";

it.effect("peer.onto.vibe is exactly what peer.onto lowers to", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const source = yield* fs.readFileString(`${import.meta.dirname}/peer.onto`);
    const lowered = yield* lower(source);
    assert.strictEqual(
      lowered.code,
      yield* fs.readFileString(`${import.meta.dirname}/peer.onto.vibe`),
    );
  }).pipe(Effect.provide(NodeServices.layer)),
);

it("only an open link request may be answered, by the user", () => {
  const names = (state: string, actor: string) =>
    Onto.validActions(PeerOntology.ontology, "LinkRequest", state, actor).map(
      (action) => action.name,
    );
  assert.deepStrictEqual(names("pending", "user"), ["AnswerLinkRequest", "CancelLinkRequest"]);
  for (const state of ["linked", "declined", "cancelled", "failed"])
    assert.deepStrictEqual(names(state, "user"), []);
  assert.deepStrictEqual(names("new", "provider"), ["RequestEnvironmentLink"]);
});

type Card = Parameters<typeof PeerOntology.decideAnswerLinkRequest>[0] & {};
const STATUS = Schema.Literals(["pending", "linked", "declined", "cancelled", "failed"]);

it.prop(
  "an answer is refused with the reason the hand-written check gave",
  { present: Schema.Boolean, status: STATUS },
  ({ present, status }) => {
    const card = present
      ? ({ id: "item-1", threadId: "thread-1", linkStatus: status } as unknown as Card)
      : undefined;
    // PeerLinkRequests.answer, before peer.onto declared it.
    const expected =
      card === undefined ? "not_found" : card.linkStatus !== "pending" ? "already_answered" : null;
    const decision = PeerOntology.decideAnswerLinkRequest(card, {});
    const got =
      decision._tag === "Allowed"
        ? null
        : decision.cause === "Missing"
          ? "not_found"
          : "already_answered";
    assert.strictEqual(got, expected);
  },
  { arbitrary: { runs: 200, seed: 20261201 } },
);

const NOW = DateTime.makeUnsafe(Date.parse("2026-12-01T12:00:00.000Z"));
type Link = Parameters<typeof PeerOntology.decideUsePeerLink>[0] & {};

it.prop(
  "a link is usable exactly while it has not expired, at millisecond edges",
  { offsetMs: Schema.Literals([-60_000, -1, 0, 1, 60_000]), present: Schema.Boolean },
  ({ offsetMs, present }) => {
    const environmentId = "env-peer" as EnvironmentId;
    const link = present
      ? ({
          environmentId,
          label: "vps",
          expiresAt: DateTime.add(NOW, { milliseconds: offsetMs }),
        } as unknown as Link)
      : undefined;
    const decision = PeerOntology.decideUsePeerLink(link, { environmentId, now: NOW });
    if (link === undefined) {
      assert.deepStrictEqual(decision, {
        _tag: "Refused",
        action: "UsePeerLink",
        cause: "Missing",
        message:
          "This environment is not linked to env-peer. t3_environment_links lists the linked ones.",
      });
      return;
    }
    // PeerLinks.resolve refused, and PeerLinkRequests.usableLink dropped, a link with expiresAt <= now.
    assert.strictEqual(decision._tag === "Allowed", DateTime.isGreaterThan(link.expiresAt, NOW));
    if (decision._tag === "Refused") {
      assert.strictEqual(
        decision.message,
        "The link to vps expired. Link it again with a new pairing code from vps.",
      );
    }
  },
  { arbitrary: { runs: 200, seed: 20261201 } },
);

it("a link request links to the thread it was asked in", () => {
  const threads = [{ id: "thread-1" }, { id: "thread-2" }] as unknown as Parameters<
    typeof PeerOntology.threadOfLinkRequest
  >[1];
  const card = { id: "item-1", threadId: "thread-2", linkStatus: "pending" } as unknown as Card;
  assert.strictEqual(PeerOntology.threadOfLinkRequest(card, threads)?.id, "thread-2");
  assert.deepStrictEqual(PeerOntology.linkRequestsOfThread([...threads][1]!, [card]), [card]);
});
