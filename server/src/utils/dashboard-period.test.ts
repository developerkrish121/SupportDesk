import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bucketKeys, dashboardPeriod } from "./dashboard-period.js";

describe("dashboard UTC periods", () => {
  const now = new Date("2026-11-10T12:00:00.000Z");

  it("normalizes presets to inclusive/exclusive UTC calendar boundaries", () => {
    const period = dashboardPeriod({ range: "7d" }, now);
    assert.equal(period.from.toISOString(), "2026-11-04T00:00:00.000Z");
    assert.equal(period.to.toISOString(), "2026-11-11T00:00:00.000Z");
    assert.equal(period.bucket, "day");
    assert.equal(bucketKeys(period).length, 7);
  });

  it("uses weekly buckets for custom ranges over 90 days", () => {
    const period = dashboardPeriod(
      {
        range: "custom",
        from: "2026-01-01T00:00:00.000Z",
        to: "2026-05-01T00:00:00.000Z",
      },
      now,
    );
    assert.equal(period.bucket, "week");
    assert.equal(bucketKeys(period)[0], "2025-12-29");
  });

  it("rejects invalid custom and future-only ranges", () => {
    assert.throws(() => dashboardPeriod({ range: "custom" }, now));
    assert.throws(() =>
      dashboardPeriod(
        {
          range: "custom",
          from: "2026-11-12T00:00:00.000Z",
          to: "2026-11-13T00:00:00.000Z",
        },
        now,
      ),
    );
    assert.throws(() =>
      dashboardPeriod(
        {
          range: "custom",
          from: "2025-01-01T00:00:00.000Z",
          to: "2026-11-01T00:00:00.000Z",
        },
        now,
      ),
    );
  });
});
