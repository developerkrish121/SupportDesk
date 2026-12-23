import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { safeSlaErrorName } from "./sla.js";

describe("SLA failure sanitization", () => {
  it("keeps safe error classes without retaining messages", () => {
    const error = new Error("mongodb://username:password@example.invalid");
    assert.equal(safeSlaErrorName(error), "Error");
    assert.doesNotMatch(safeSlaErrorName(error), /username|password|mongodb/);
  });

  it("normalizes custom or unknown failure names", () => {
    const custom = new Error("secret provider response");
    custom.name = "secret provider response";
    assert.equal(safeSlaErrorName(custom), "SlaEvaluationError");
    assert.equal(safeSlaErrorName("secret"), "UnknownError");
  });
});
