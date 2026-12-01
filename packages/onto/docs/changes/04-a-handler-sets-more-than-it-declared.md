# Change 4: a handler changes more than its action said

This one was not staged. It happened while moving the server onto the event constructors.

**Before this branch.** A handler built its event by hand: `payload: { ...state.run, status: "preparing", completedAt: null }`. Nothing compared what it wrote with what anyone had said the command changes.

**Now.** `emitRetryPreparedRun` only accepts the properties the action `sets`. The ontology said `sets status`. The handler also clears `completedAt`, so the server stopped compiling, at the call, naming the property.

```text
$ cd apps/server && vibelang --noEmit
src/orchestration-v2/Orchestrator.vibe(9509,82): error TS2353: Object literal may only specify known properties, and 'completedAt' does not exist in type '{ readonly status: "preparing"; }'.

$ diff apps/server/src/ontology/t3code.onto
 action RetryPreparedRun on Run {
   by user
   command "prepared-run.retry"
-  sets status
+  sets status, completedAt
   emits "run.updated"
 }

$ onto compile && cd apps/server && vibelang --noEmit
(no error in Orchestrator.vibe)
```

The fix stayed in. The ontology now says what the command really changes, and `onto explain RetryPreparedRun` tells an agent the same.
