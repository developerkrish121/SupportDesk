import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AttachmentStorage } from "./attachment-storage.js";
import { cleanupStoredAttachments } from "./attachment-cleanup.js";

describe("attachment orphan cleanup", () => {
  it("logs failed cleanup with request context but no storage identifiers", async (context) => {
    const original = console.error;
    context.after(() => {
      console.error = original;
    });
    const logs: string[] = [];
    console.error = (value?: unknown) => logs.push(String(value));
    const storage = {
      async delete(key: string) {
        if (key === "private-storage-key") throw new Error("provider secret");
      },
    } as AttachmentStorage;

    await cleanupStoredAttachments(
      storage,
      ["private-storage-key"],
      "safe-request-id",
    );

    assert.equal(logs.length, 1);
    assert.match(logs[0]!, /attachment_cleanup_failed/);
    assert.match(logs[0]!, /safe-request-id/);
    assert.doesNotMatch(logs[0]!, /private-storage-key|provider secret/);
  });

  it("remains idempotent and silent when objects are already absent", async (context) => {
    const original = console.error;
    context.after(() => {
      console.error = original;
    });
    const logs: string[] = [];
    console.error = (value?: unknown) => logs.push(String(value));
    const storage = { async delete() {} } as AttachmentStorage;

    await cleanupStoredAttachments(storage, ["missing"], "request-id");
    await cleanupStoredAttachments(storage, ["missing"], "request-id");

    assert.deepEqual(logs, []);
  });
});
