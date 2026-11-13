import assert from "node:assert/strict";
import { describe, it } from "node:test";
import request from "supertest";
import { createApp } from "./app.js";
import type { Environment } from "./config/env.js";

const environment: Environment = {
  NODE_ENV: "test",
  PORT: 4000,
  MONGODB_URI: "mongodb://localhost:27017/supportdesk-test",
  APP_ORIGIN: "http://localhost:5173",
  API_ORIGIN: "http://localhost:4000",
  TRUST_PROXY_HOPS: 0,
  COOKIE_SAME_SITE: "lax",
};

describe("API status endpoints", () => {
  const app = createApp(environment);

  it("reports process health without requiring the database", async () => {
    const response = await request(app).get("/api/v1/health");

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { status: "ok" });
  });

  it("reports not ready while MongoDB is disconnected", async () => {
    const response = await request(app).get("/api/v1/readiness");

    assert.equal(response.status, 503);
    assert.deepEqual(response.body, {
      status: "not_ready",
      checks: { database: "disconnected" },
    });
  });

  it("rejects invalid registration before database access", async () => {
    const response = await request(app)
      .post("/api/v1/auth/admin/register")
      .send({ name: "A", email: "invalid", password: "weak" });

    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, "VALIDATION_ERROR");
  });
});
