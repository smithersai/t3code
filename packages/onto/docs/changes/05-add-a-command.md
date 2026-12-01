# Change 5: the server accepts a command nobody declared

**Before this branch.** A new command was a new case in the orchestrator's dispatch switch and a hand-written guard. Nothing asked who may send it or which states it is valid in, and nothing listed it for an agent.

**Now.** Every command is an action with a `command` line, and the compiler writes one decider per object that takes the command itself. To show what happens when the two drift apart, the `command` line was taken away from `PinThread`, which is the same as the server accepting a `thread.pin` that no action declares. The ontology is still sound. The server is not: the compiler stops at the call that hands thread commands to the ontology, and at the test line that says every server command is an action.

```text
$ diff apps/server/src/ontology/t3code.onto
@@ -588,5 +588,4 @@
 action PinThread on Thread {
   by user
-  command "thread.pin"
   input threadId: ThreadId
   invalid says it.deletedAt !== null ? `Thread ${input.threadId} is deleted.` : `Thread ${input.threadId} is archived.`

$ onto check
apps/server/src/ontology/t3code.onto: sound. 14 objects, 18 links, 6 lifecycles, 96 actions, 6 derived, 2 shapes, 41 events.

$ onto compile
wrote apps/server/src/ontology/t3code.onto.vibe

$ vibelang --noEmit   (apps/server)
src/ontology/t3code.onto.test.ts(21,7): error TS2322: Type 'true' is not assignable to type 'never'.
src/ontology/t3code.onto.test.ts(72,48): error TS2820: Type '"thread.pin"' is not assignable to type '"checkpoint.rollback.fail" | "provider.switch" | "queue.resume" | "thread.active.reorder" | "thread.archive" | "thread.auto-settle" | "thread.auto-settle.set" | "thread.background-work.settle" | ... 30 more ... | "thread.visit"'. Did you mean '"thread.unpin"'?
src/ontology/t3code.onto.test.ts(76,5): error TS2820: Type '"thread.pin"' is not assignable to type '"checkpoint.rollback.fail" | "provider.switch" | "queue.resume" | "thread.active.reorder" | "thread.archive" | "thread.auto-settle" | "thread.auto-settle.set" | "thread.background-work.settle" | ... 30 more ... | "thread.visit"'. Did you mean '"thread.unpin"'?
src/orchestration-v2/Orchestrator.vibe(2797,57): error TS2345: Argument of type '{ readonly type: "thread.archive"; readonly commandId: string & Brand<"CommandId">; readonly threadId: string & Brand<"ThreadId">; } | { readonly type: "thread.unarchive"; readonly commandId: string & Brand<...>; readonly threadId: string & Brand<...>; } | ... 21 more ... | ...' is not assignable to parameter of type 'ThreadCommand'.
```

(Lines longer than 430 characters are cut with `…`.) Put the `command` line back, or declare a new action with it, and all four errors go. The change was undone.
