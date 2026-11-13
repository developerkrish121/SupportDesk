import assert from "node:assert/strict";
import { describe, it } from "node:test";
import request from "supertest";
import { createApp } from "./app.js";
import { parseEnvironment } from "./config/env.js";

const environment = parseEnvironment({
  NODE_ENV: "production",
  PORT: "4000",
  MONGODB_URI: "mongodb://localhost:27017/supportdesk-production",
  APP_ORIGIN: "https://supportdesk.example",
  API_ORIGIN: "https://api.supportdesk.example",
  SESSION_SECRET: "a-production-secret-with-more-than-32-characters",
  TRUST_PROXY_HOPS: "1",
  COOKIE_SAME_SITE: "none",
  EMAIL_PROVIDER_API_KEY: "configured-for-validation",
  EMAIL_FROM: "support@example.test",
});

describe("production HTTP hardening", () => {
  it("sets security and correlation headers without exposing infrastructure", async () => {
    const response = await request(createApp(environment))
      .get("/api/v1/health")
      .set("X-Request-ID", "test-request-123");
    assert.equal(response.status, 200);
    assert.equal(response.headers["x-request-id"], "test-request-123");
    assert.equal(response.headers["x-content-type-options"], "nosniff");
    assert.equal(response.headers["x-powered-by"], undefined);
    assert.equal(JSON.stringify(response.body).includes("mongodb"), false);
  });

  it("authorizes only the configured credentialed CORS origin", async () => {
    const app = createApp(environment);
    const allowed = await request(app)
      .get("/api/v1/health")
      .set("Origin", environment.APP_ORIGIN);
    assert.equal(
      allowed.headers["access-control-allow-origin"],
      environment.APP_ORIGIN,
    );
    assert.equal(allowed.headers["access-control-allow-credentials"], "true");
    const rejected = await request(app)
      .get("/api/v1/health")
      .set("Origin", "https://attacker.example");
    assert.equal(rejected.headers["access-control-allow-origin"], undefined);
  });

  it("returns safe errors for malformed and oversized JSON", async () => {
    const app = createApp(environment);
    const malformed = await request(app)
      .post("/api/v1/auth/login")
      .set("Content-Type", "application/json")
      .send('{"email":');
    assert.equal(malformed.status, 400);
    assert.deepEqual(malformed.body, {
      error: {
        code: "INVALID_JSON",
        message: "The request body contains invalid JSON.",
      },
    });
    const oversized = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "a".repeat(110_000) });
    assert.equal(oversized.status, 413);
    assert.equal(oversized.body.error.code, "PAYLOAD_TOO_LARGE");
  });

  it("rate-limits repeated authentication attempts", async () => {
    const app = createApp(environment);
    for (let attempt = 0; attempt < 20; attempt += 1)
      assert.equal(
        (
          await request(app)
            .post("/api/v1/auth/login")
            .send({ email: "invalid", password: "" })
        ).status,
        400,
      );
    const limited = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "invalid", password: "" });
    assert.equal(limited.status, 429);
    assert.equal(limited.headers["ratelimit-policy"] !== undefined, true);
  });

  it("requires authentication for protected analytics", async () => {
    const response = await request(createApp(environment)).get(
      "/api/v1/workspaces/507f1f77bcf86cd799439011/dashboard/admin",
    );
    assert.equal(response.status, 401);
  });
});
