import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { lower, Onto } from "@t3tools/onto";
import type { GuestShareId, ThreadGuestShare } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schema from "effect/Schema";

import * as GuestOntology from "./guest.onto.vibe";

it.effect("guest.onto.vibe is exactly what guest.onto lowers to", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const source = yield* fs.readFileString(`${import.meta.dirname}/guest.onto`);
    const lowered = yield* lower(source);
    assert.strictEqual(
      lowered.code,
      yield* fs.readFileString(`${import.meta.dirname}/guest.onto.vibe`),
    );
  }).pipe(Effect.provide(NodeServices.layer)),
);

it("a guest may redeem an invite, and only a joined guest may use the share", () => {
  const names = (state: string, actor: string) =>
    Onto.validActions(GuestOntology.ontology, "GuestShare", state, actor).map(
      (action) => action.name,
    );
  assert.deepStrictEqual(names("invited", "guest"), ["RedeemGuestInvite"]);
  assert.deepStrictEqual(names("joined", "guest"), [
    "RedeemGuestInvite",
    "UseGuestSession",
    "SubmitGuestMessage",
  ]);
  assert.deepStrictEqual(names("new", "user"), ["OpenGuestShare"]);
  assert.deepStrictEqual(names("joined", "user"), []);
  assert.deepStrictEqual(GuestOntology.guestRole.may, [
    "RedeemGuestInvite",
    "UseGuestSession",
    "SubmitGuestMessage",
  ]);
});

const NOW = Date.parse("2026-12-01T00:00:00.000Z");
const share = (
  id: string,
  guestName: string | null,
  host: string,
  expiresInMs: number,
): ThreadGuestShare => ({
  id: id as GuestShareId,
  host: host as ThreadGuestShare["host"],
  createdAt: DateTime.formatIso(DateTime.makeUnsafe(NOW - 1000)) as ThreadGuestShare["createdAt"],
  expiresAt: DateTime.formatIso(
    DateTime.makeUnsafe(NOW + expiresInMs),
  ) as ThreadGuestShare["expiresAt"],
  guestName: guestName as ThreadGuestShare["guestName"],
  messages: [],
});

// The guard GuestShareService.authorize wrote by hand before guest.onto declared it.
const handWrittenInactive = (input: {
  readonly kind: "invite" | "session";
  readonly share: ThreadGuestShare | undefined;
  readonly claimedShareId: string;
  readonly sharingEnabled: boolean;
  readonly archived: boolean;
  readonly deleted: boolean;
  readonly connectHost: string | null;
}) =>
  !input.sharingEnabled ||
  !input.share ||
  input.share.id !== input.claimedShareId ||
  input.archived ||
  input.deleted ||
  NOW >= Date.parse(input.share.expiresAt) ||
  (input.kind === "session" && input.share.guestName === null) ||
  input.connectHost !== input.share.host;

it.prop(
  "the guest deciders refuse exactly the shares the hand-written guard refused",
  {
    kind: Schema.Literals(["invite", "session"]),
    present: Schema.Boolean,
    id: Schema.Literals(["share-a", "share-b"]),
    claimedShareId: Schema.Literals(["share-a", "share-b"]),
    guestName: Schema.Literals(["", "Ada"]),
    host: Schema.Literals(["one.t3.dev", "two.t3.dev"]),
    connectHost: Schema.Literals(["one.t3.dev", "two.t3.dev", ""]),
    expiresInMs: Schema.Literals([-1, 0, 1, 60_000]),
    sharingEnabled: Schema.Boolean,
    archived: Schema.Boolean,
    deleted: Schema.Boolean,
  },
  (generated) => {
    const current = generated.present
      ? share(
          generated.id,
          generated.guestName === "" ? null : generated.guestName,
          generated.host,
          generated.expiresInMs,
        )
      : undefined;
    const connectHost = generated.connectHost === "" ? null : generated.connectHost;
    const access = {
      shareId: generated.claimedShareId as GuestShareId,
      sharingEnabled: generated.sharingEnabled,
      threadOpen: !generated.archived && !generated.deleted,
      now: NOW,
      host: connectHost,
    };
    const decision =
      generated.kind === "invite"
        ? GuestOntology.decideRedeemGuestInvite(current, access)
        : GuestOntology.decideUseGuestSession(current, access);
    const expected = handWrittenInactive({ ...generated, share: current, connectHost });
    assert.strictEqual(decision._tag === "Refused", expected);
  },
  { arbitrary: { runs: 400, seed: 20261201 } },
);

it("submitting checks the page's share and an empty message after access", () => {
  const joined = share("share-a", "Ada", "one.t3.dev", 60_000);
  const access = {
    shareId: "share-a" as GuestShareId,
    sharingEnabled: true,
    threadOpen: true,
    now: NOW,
    host: "one.t3.dev",
  };
  const submit = (pageShareId: string, text: string, uploads: number) =>
    GuestOntology.decideSubmitGuestMessage(joined, {
      ...access,
      pageShareId: pageShareId as GuestShareId,
      text,
      uploads,
    });
  assert.strictEqual(submit("share-a", "hi", 0)._tag, "Allowed");
  assert.strictEqual(submit("share-a", "", 1)._tag, "Allowed");
  assert.deepInclude(submit("share-b", "hi", 0), { cause: "StalePage" });
  assert.deepInclude(submit("share-a", "", 0), { cause: "Empty" });
  assert.deepInclude(
    GuestOntology.decideSubmitGuestMessage(joined, {
      ...access,
      sharingEnabled: false,
      pageShareId: "share-b" as GuestShareId,
      text: "",
      uploads: 0,
    }),
    { cause: "SharingOff" },
  );
});

it("opening a link needs sharing on and a T3 Connect host", () => {
  assert.strictEqual(
    GuestOntology.decideOpenGuestShare(undefined, { sharingEnabled: true, host: "one.t3.dev" })
      ._tag,
    "Allowed",
  );
  assert.deepInclude(
    GuestOntology.decideOpenGuestShare(undefined, { sharingEnabled: false, host: null }),
    { cause: "Disabled" },
  );
  assert.deepInclude(
    GuestOntology.decideOpenGuestShare(undefined, { sharingEnabled: true, host: null }),
    { cause: "ConnectUnavailable" },
  );
});
