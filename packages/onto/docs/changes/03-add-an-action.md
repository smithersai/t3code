# Change 3: add an action

**Before this branch.** A new command meant a new arm in the orchestrator's dispatch switch and a hand-written guard on the request's status. Whether the guard matched the other guards on the same object was up to the author.

**Now.** Declare the action. The ontology compiler refuses it until a lifecycle says when it is valid, and names the lifecycle to add it to:

```text
$ diff
@@ -376,6 +376,12 @@
   refuse NotResumable when it.responseCapability.type !== "live" || it.responseCapability.providerSessionId !== input.providerSessionId says "request-not-resumable"
 }
 
+action ReopenRuntimeRequest on RuntimeRequest {
+  by user
+  sets status
+  emits "runtime-request.updated"
+}
+
 derive isAnswerable on RuntimeRequest: boolean = it.status === "pending" && it.responseCapability.type !== "not_resumable"
 derive answerRoute on RuntimeRequest: "provider" | "message" | "none" = it.responseCapability.type === "live" ? "provider" : it.responseCapability.type === "message" ? "message" : "none"
 

$ onto check
apps/server/src/ontology/t3code.onto:379: action ReopenRuntimeRequest is used by no lifecycle, so nothing says when it is valid. Add `<state> -> <state> by ReopenRuntimeRequest` or `stay <states> by ReopenRuntimeRequest` to a lifecycle of RuntimeRequest: RuntimeRequestStatus.
```

Add `expired -> pending by ReopenRuntimeRequest`. It refuses again: the ontology said an expired request is finished.

```text
$ onto check
apps/server/src/ontology/t3code.onto:327: lifecycle RuntimeRequestStatus leaves `expired`, which is declared terminal. Remove it from `terminal` or remove this move.
```

Take `expired` out of `terminal`. Sound. The decider exists, the server still compiles, and anyone can ask when the action is valid:

```text
$ diff
@@ -318,12 +318,13 @@
 lifecycle RuntimeRequestStatus of RuntimeRequest.status {
   states pending, resolved, expired, cancelled
   initial pending
-  terminal resolved, expired, cancelled
+  terminal resolved, cancelled
   new -> pending by OpenRuntimeRequest
   pending -> resolved by RespondToRuntimeRequest when "the user answers or decides"
   pending -> resolved by DismissUserInput when "the user dismisses a question the provider let go of"
   pending -> cancelled by CancelRuntimeRequest
   pending -> expired by ExpireRuntimeRequest
+  expired -> pending by ReopenRuntimeRequest
   stay resolved by DeliverRuntimeRequestResponse
 }
 
@@ -376,6 +377,12 @@
   refuse NotResumable when it.responseCapability.type !== "live" || it.responseCapability.providerSessionId !== input.providerSessionId says "request-not-resumable"
 }
 
+action ReopenRuntimeRequest on RuntimeRequest {
+  by user
+  sets status
+  emits "runtime-request.updated"
+}
+
 derive isAnswerable on RuntimeRequest: boolean = it.status === "pending" && it.responseCapability.type !== "not_resumable"
 derive answerRoute on RuntimeRequest: "provider" | "message" | "none" = it.responseCapability.type === "live" ? "provider" : it.responseCapability.type === "message" ? "message" : "none"
 

$ onto check
apps/server/src/ontology/t3code.onto: sound. 14 objects, 18 links, 5 lifecycles, 40 actions, 6 derived, 2 shapes.

$ onto compile
wrote apps/server/src/ontology/t3code.onto.vibe

$ vibelang --noEmit   (apps/server)
(no errors)

$ onto can t3code.onto ReopenRuntimeRequest expired
Yes. ReopenRuntimeRequest moves RuntimeRequest from expired to pending. Run by: user.

$ onto can t3code.onto ReopenRuntimeRequest resolved
No. ReopenRuntimeRequest is not valid while RuntimeRequest is resolved. Valid in: expired.

$ grep -o "export function decideReopenRuntimeRequest[^{]*" t3code.onto.vibe
export function decideReopenRuntimeRequest(it: RuntimeRequest | undefined, input: ReopenRuntimeRequestInput): Onto.Decision<"ReopenRuntimeRequest", RuntimeRequest, RuntimeRequestStatus, RuntimeRequestStatus, ReopenRuntimeRequestCause> 
```
