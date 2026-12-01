import { assert, it } from "@effect/vitest";

import * as GuestOntology from "../guest/guest.onto.vibe";
import * as PeerOntology from "../peer/peer.onto.vibe";
import * as PreviewOntology from "../preview/preview.onto.vibe";
import * as ProjectOntology from "../project/project.onto.vibe";
import * as TaskOntology from "../scheduledTasks/scheduledTasks.onto.vibe";
import { RPC_REQUIRED_SCOPES } from "./RpcAuthorization.vibe";

// The rpc and requires lines of the server's .onto files, lowered to one
// method-to-scope table per file. Each must equal what RpcAuthorization's
// hand-written table says today, before that table can be lowered from them.
const DECLARED: ReadonlyArray<Readonly<Record<string, string>>> = [
  GuestOntology.rpcScopes,
  PeerOntology.rpcScopes,
  PreviewOntology.rpcScopes,
  ProjectOntology.rpcScopes,
  TaskOntology.rpcScopes,
];

const HAND_WRITTEN: Readonly<Record<string, string>> = RPC_REQUIRED_SCOPES;

it("every method an action declares requires the scope RpcAuthorization requires for it", () => {
  const declared = DECLARED.flatMap((table) => Object.entries(table));
  assert.deepStrictEqual(
    declared.map(([method]) => [method, HAND_WRITTEN[method]]),
    declared,
  );
});

it("declares the scope of each method the server's actions run", () => {
  assert.deepStrictEqual(DECLARED.flatMap((table) => Object.keys(table)).toSorted(), [
    "guestShare.create",
    "peerLinks.answerRequest",
    "peerLinks.link",
    "preview.navigate",
    "preview.reportStatus",
    "projectClone.cancel",
    "projectClone.retry",
    "projectClone.start",
    "scheduledTasks.setEnabled",
    "worktreeSetup.cancel",
  ]);
});
