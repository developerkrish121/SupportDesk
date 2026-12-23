import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export type E2ERunManifest = {
  runId: string;
  databaseName: "supportdesk_test";
  createdAt: string;
  resources: Record<string, string[]>;
  relationships: {
    primaryWorkspaceId: string;
    isolationWorkspaceId: string;
    adminUserId: string;
    agentUserId: string;
    customerUserId: string;
  };
};

const FORBIDDEN_KEYS = new Set([
  "password",
  "token",
  "cookie",
  "connectionString",
  "mongoUri",
  "secret",
]);

export function assertManifestSafe(
  value: unknown,
): asserts value is E2ERunManifest {
  inspect(value);
}

export async function writeRunManifest(
  manifest: E2ERunManifest,
  path: string,
): Promise<void> {
  assertManifestSafe(manifest);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(manifest, null, 2)}\n`, {
    encoding: "utf8",
    flag: "wx",
  });
}

function inspect(value: unknown): void {
  if (!value || typeof value !== "object") return;
  for (const [key, nested] of Object.entries(value)) {
    if (FORBIDDEN_KEYS.has(key))
      throw new Error(`Run manifests cannot contain ${key}.`);
    inspect(nested);
  }
}
