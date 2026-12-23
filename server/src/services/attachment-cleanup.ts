import type { AttachmentStorage } from "./attachment-storage.js";

export async function cleanupStoredAttachments(
  storage: AttachmentStorage,
  keys: string[],
  requestId: string,
): Promise<void> {
  const results = await Promise.allSettled(
    keys.map((key) => storage.delete(key)),
  );
  if (results.some((result) => result.status === "rejected"))
    console.error(
      JSON.stringify({
        level: "error",
        event: "attachment_cleanup_failed",
        requestId,
      }),
    );
}
