import { readFile, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import {
  cleanupE2ERun,
  provisionE2ERun,
  type ProvisionedE2ERun,
} from "./fixtures/lifecycle.js";
import { loadE2EEnvironment } from "./fixtures/environment.js";
import {
  assertManifestSafe,
  writeRunManifest,
  type E2ERunManifest,
} from "./fixtures/manifest.js";

test.describe.configure({ mode: "serial" });

test("run manifests reject secret-bearing fields", () => {
  expect(() =>
    assertManifestSafe({ runId: "safe", password: "not-safe" }),
  ).toThrow(/cannot contain password/);
});

test("run manifests contain only IDs and resource relationships", async () => {
  const path = resolve("e2e", ".tmp", "manifest-safety-test.json");
  const manifest: E2ERunManifest = {
    runId: "00000000-0000-4000-8000-000000000000",
    databaseName: "supportdesk_test",
    createdAt: "2026-01-01T00:00:00.000Z",
    resources: { users: ["000000000000000000000001"] },
    relationships: {
      primaryWorkspaceId: "000000000000000000000002",
      isolationWorkspaceId: "000000000000000000000003",
      adminUserId: "000000000000000000000004",
      agentUserId: "000000000000000000000005",
      customerUserId: "000000000000000000000006",
    },
  };
  try {
    await writeRunManifest(manifest, path);
    expect(JSON.parse(await readFile(path, "utf8"))).toEqual(manifest);
  } finally {
    await rm(path, { force: true });
  }
});

test("supported flows provision isolated roles and exact-ID cleanup restores baseline", async () => {
  test.setTimeout(90_000);
  let run: ProvisionedE2ERun | undefined;
  try {
    run = await provisionE2ERun(loadE2EEnvironment());
    expect(run.manifest.resources.users).toHaveLength(3);
    expect(run.manifest.resources.workspaces).toHaveLength(2);
    expect(run.manifest.resources.memberships).toHaveLength(4);
    expect(run.manifest.relationships.primaryWorkspaceId).not.toBe(
      run.manifest.relationships.isolationWorkspaceId,
    );
  } finally {
    if (run) await cleanupE2ERun(run.cleanup, run.baseline);
  }
});
