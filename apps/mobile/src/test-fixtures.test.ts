import { ProviderInstanceId, ThreadId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { makeThreadShellFixture } from "./test-fixtures";

it("keeps shell defaults when the caller only supplies a title", () => {
  const shell = makeThreadShellFixture({ title: "Custom" });
  expect(shell).toMatchObject({
    id: "thread-test",
    title: "Custom",
    projectId: "project-test",
    providerInstanceId: "codex",
    modelSelection: { instanceId: "codex" },
  });
  expect(shell.lineage.rootThreadId).toBe(shell.id);
});

it("derives lineage and model defaults from the supplied IDs", () => {
  const id = ThreadId.make("custom");
  const providerInstanceId = ProviderInstanceId.make("fixture");
  const shell = makeThreadShellFixture({ id, providerInstanceId, branch: null });
  expect(shell.lineage.rootThreadId).toBe(id);
  expect(shell.modelSelection.instanceId).toBe(providerInstanceId);
  expect(shell.source.branch).toBeNull();
});
