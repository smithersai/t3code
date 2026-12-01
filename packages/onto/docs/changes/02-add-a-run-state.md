# Change 2: add a run state

**Before this branch.** Run states were ten string literals in the contract and bare comparisons across the server (`Orchestrator.vibe` alone compares a status to `"queued"`, `"preparing"`, `"starting"`, `"running"` or `"waiting"` in dozens of places). Adding `paused` meant editing the contract and then reading every one of those comparisons to decide whether it should include the new state. The compiler stayed silent.

**Now.** Add the word to one line. The ontology compiler refuses a state nothing reaches:

```text
$ diff
@@ -437,7 +437,7 @@
 // --- runs: one user message answered by a provider ---------------------------------
 
 lifecycle RunStatus of Run.status {
-  states preparing, queued, starting, running, waiting, completed, interrupted, failed, cancelled, rolled_back
+  states preparing, queued, starting, running, waiting, completed, interrupted, failed, cancelled, rolled_back, paused
   initial preparing, queued
   terminal interrupted, cancelled, rolled_back
   new -> queued by DispatchMessage when "the message can start or wait its turn"

$ onto check
apps/server/src/ontology/t3code.onto:439: lifecycle RunStatus has state `paused`, which nothing reaches. Add `<state> -> paused by <Action>`, list it under `initial`, or remove it.
```

Add the moves in and out. It refuses a move by an action that does not exist, and lists the ones that do:

```text
$ diff
@@ -437,7 +437,7 @@
 // --- runs: one user message answered by a provider ---------------------------------
 
 lifecycle RunStatus of Run.status {
-  states preparing, queued, starting, running, waiting, completed, interrupted, failed, cancelled, rolled_back
+  states preparing, queued, starting, running, waiting, completed, interrupted, failed, cancelled, rolled_back, paused
   initial preparing, queued
   terminal interrupted, cancelled, rolled_back
   new -> queued by DispatchMessage when "the message can start or wait its turn"
@@ -462,6 +462,8 @@
   running -> interrupted by InterruptRun when "stopped while running"
   waiting -> interrupted by InterruptRun when "stopped while waiting"
   completed -> rolled_back by RollBackRun
+  running -> paused by PauseRun
+  paused -> running by ResumeRun
 }
 
 action DispatchMessage on Run {

$ onto check
apps/server/src/ontology/t3code.onto:465: lifecycle RunStatus uses `PauseRun`, which is not a declared action. Actions on Run: DispatchMessage, StartQueuedRun, ReleaseQueuedRun, CancelQueuedRun, EditQueuedRun, ReportPreparedRunProgress, ReleasePreparedRun, FailPreparedRun, RetryPreparedRun, BeginRun, AwaitRun, ResumeRun, CompleteRun, FailRun, InterruptRun, RollBackRun.
```

Declare `action PauseRun on Run { by user … }`, and tell the two `ResumeRun` moves apart with `when`. The ontology is sound. Now Vibe reports what is left outside the ontology: the contract does not have the state yet.

```text
$ onto check
apps/server/src/ontology/t3code.onto: sound. 14 objects, 18 links, 5 lifecycles, 40 actions, 6 derived, 2 shapes.

$ onto compile
wrote apps/server/src/ontology/t3code.onto.vibe

$ vibelang --noEmit   (apps/server)
src/ontology/t3code.onto.vibe(439,289): error TS2344: Type '"cancelled" | "completed" | "failed" | "interrupted" | "paused" | "preparing" | "queued" | "rolled_back" | "running" | "starting" | "waiting"' does not satisfy the constraint '"cancelled" | "completed" | "failed" | "interrupted" | "preparing" | "queued" | "rolled_back" | "running" | "starting" | "waiting"'.
  Type '"paused"' is not assignable to type '"cancelled" | "completed" | "failed" | "interrupted" | "preparing" | "queued" | "rolled_back" | "running" | "starting" | "waiting"'.
```

Line 439 is the `lifecycle RunStatus` line of `t3code.onto`. The lowered file keeps line numbers, so the error points at the source. Add `"paused"` to `OrchestrationV2RunStatus` in `packages/contracts` and to the `status` line of `object Run`, and the build is green.
