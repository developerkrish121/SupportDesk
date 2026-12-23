import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

describe("SLA Cron and realtime source safeguards", () => {
  it("keeps the SLA evaluator on the guarded five-minute Cron command", async () => {
    const source = await readFile(
      new URL("../../render.yaml", import.meta.url),
      "utf8",
    );
    assert.match(source, /schedule: "\*\/5 \* \* \* \*"/);
    assert.match(source, /startCommand: npm run sla:evaluate -w server/);
  });

  it("keeps SLA event and notification deduplication indexes", async () => {
    const event = await readFile(
      new URL("./models/sla-event.ts", import.meta.url),
      "utf8",
    );
    const notification = await readFile(
      new URL("./models/notification.ts", import.meta.url),
      "utf8",
    );
    assert.match(event, /ticketId: 1, milestone: 1, kind: 1.*unique: true/s);
    assert.match(notification, /recipientId: 1, slaEventId: 1.*unique: true/s);
  });

  it("disconnects user sockets immediately after password reset", async () => {
    const source = await readFile(
      new URL("./routes/auth.ts", import.meta.url),
      "utf8",
    );
    const resetRoute = source.slice(source.indexOf('"/password/reset"'));
    assert.match(
      resetRoute,
      /revokeUserSockets\(record\.userId\.toString\(\)\)/,
    );
  });

  it("logs only sanitized SLA worker failure metadata", async () => {
    const source = await readFile(
      new URL("./sla-worker.ts", import.meta.url),
      "utf8",
    );
    assert.match(source, /event: "sla_evaluation_failed"/);
    assert.match(source, /errorName: safeSlaErrorName\(error\)/);
    assert.doesNotMatch(source, /error\.message/);
  });
});
