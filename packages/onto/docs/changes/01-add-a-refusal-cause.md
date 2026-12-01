# Change 1: add a reason a request's answer cannot be delivered

**Before this branch.** The delivery guard was three hand-written `if` blocks in `RuntimeRequestService.vibe`, and the reason was a string typed at each `throw`. A new reason meant a new `if`, a new string in the error's schema, and a search for every place that reads the reason. Nothing told you when you missed one.

**Now.** One line in `t3code.onto`. The ontology is still sound, and the Vibe compiler names the one place in the server that has to handle the new cause.

```text
$ diff
@@ -374,6 +374,7 @@
   missing says "request-missing"
   invalid says "request-not-ready"
   refuse NotResumable when it.responseCapability.type !== "live" || it.responseCapability.providerSessionId !== input.providerSessionId says "request-not-resumable"
+  refuse TurnGone when it.providerTurnId === null says "request-turn-gone"
 }
 
 derive isAnswerable on RuntimeRequest: boolean = it.status === "pending" && it.responseCapability.type !== "not_resumable"

$ onto check
apps/server/src/ontology/t3code.onto: sound. 14 objects, 18 links, 5 lifecycles, 39 actions, 6 derived, 2 shapes.

$ onto compile
wrote apps/server/src/ontology/t3code.onto.vibe

$ vibelang --noEmit   (apps/server)
src/orchestration-v2/RuntimeRequestService.vibe(86,25): error EK4701: This match does not handle every case of Ontology.DeliverRuntimeRequestResponseCause: "TurnGone" is left.
  Add an arm for each case that is left, or a default arm.
```

The message is from `match (delivery.cause)` in `RuntimeRequestService.vibe`, which has no default arm. Add `when "TurnGone": …;` there and the build is green again.
