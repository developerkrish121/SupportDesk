import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import dotenv from "dotenv";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../app.js";
import { parseEnvironment } from "../config/env.js";
import { AuditEvent } from "../models/audit-event.js";
import { User } from "../models/user.js";
import { hashPassword } from "../utils/security.js";
import { TestRunCleanup } from "./test-run-cleanup.js";

dotenv.config({ path: ".env", quiet: true });
dotenv.config({ path: ".env.test", override: true, quiet: true });
if (
  process.env.TEST_DATABASE_NAME !== "supportdesk_test" ||
  !process.env.MONGODB_URI
)
  throw new Error("Phase 6 tests require supportdesk_test.");
const uri = new URL(process.env.MONGODB_URI);
uri.pathname = "/supportdesk_test";
const testEnvironment = parseEnvironment({
  ...process.env,
  NODE_ENV: "test",
  MONGODB_URI: uri.toString(),
  EMAIL_PROVIDER_API_KEY: undefined,
  EMAIL_FROM: undefined,
});
const productionEnvironment = parseEnvironment({
  ...process.env,
  NODE_ENV: "production",
  MONGODB_URI: uri.toString(),
  APP_ORIGIN: "https://supportdesk.example",
  API_ORIGIN: "https://api.supportdesk.example",
  SESSION_SECRET: "phase6-production-cookie-secret-over-32-characters",
  TRUST_PROXY_HOPS: "1",
  COOKIE_SAME_SITE: "none",
  EMAIL_PROVIDER_API_KEY: "configured-for-test-validation",
  EMAIL_FROM: "support@example.test",
});
const testApp = createApp(testEnvironment);
const productionApp = createApp(productionEnvironment);
const password = "StrongPassword123";
const runId = randomUUID().replaceAll("-", "").slice(0, 12);
const runEmail = (identity: string) => `${identity}.${runId}@example.test`;
const runSlug = (identity: string) => `${identity}-${runId}`;
const cleanup = new TestRunCleanup("supportdesk_test");

const targets = Object.fromEntries(
  ["Low", "Medium", "High", "Urgent"].map((priority) => [
    priority,
    { firstResponseMinutes: 60, resolutionMinutes: 240 },
  ]),
);

describe(
  "Phase 6 production security integration",
  { concurrency: false },
  () => {
    let admin: InstanceType<typeof User>;
    let testAgent: request.SuperAgentTest;
    let csrf: string;
    let workspaceId: string;

    before(async () => {
      await mongoose.connect(uri.toString(), { monitorCommands: true });
      assert.equal(mongoose.connection.name, "supportdesk_test");
      cleanup.attach(mongoose.connection.getClient());
      admin = await User.create({
        name: "Phase 6 Admin",
        email: runEmail("phase6-admin"),
        passwordHash: await hashPassword(password),
        emailVerifiedAt: new Date(),
      });
      testAgent = request.agent(testApp);
      const login = await testAgent
        .post("/api/v1/auth/login")
        .send({ email: admin.email, password });
      csrf = login.body.csrfToken;
    });

    after(async () => {
      try {
        const database = mongoose.connection.db;
        if (!database)
          throw new Error("Test database connection is unavailable.");
        await cleanup.cleanup(database);
      } finally {
        cleanup.detach();
        await mongoose.disconnect();
      }
    });

    it("sets secure cross-site production cookies", async () => {
      const response = await request(productionApp)
        .post("/api/v1/auth/login")
        .send({ email: admin.email, password });
      assert.equal(response.status, 200);
      const cookies = response.headers["set-cookie"] as unknown as string[];
      const session = cookies.find((cookie) =>
        cookie.startsWith("supportdesk_session="),
      );
      const csrfCookie = cookies.find((cookie) =>
        cookie.startsWith("supportdesk_csrf="),
      );
      assert.match(session!, /HttpOnly/i);
      assert.match(session!, /Secure/i);
      assert.match(session!, /SameSite=None/i);
      assert.doesNotMatch(csrfCookie!, /HttpOnly/i);
      assert.match(csrfCookie!, /Secure/i);
      assert.match(csrfCookie!, /SameSite=None/i);
    });

    it("requires CSRF and writes immutable tenant-scoped Admin audit events", async () => {
      assert.equal(
        (
          await testAgent
            .post("/api/v1/workspaces")
            .send({ name: "Blocked", slug: runSlug("phase6-blocked") })
        ).status,
        403,
      );
      const created = await testAgent
        .post("/api/v1/workspaces")
        .set("X-CSRF-Token", csrf)
        .send({ name: "Phase 6", slug: runSlug("phase6") });
      assert.equal(created.status, 201);
      workspaceId = created.body.workspace.id;
      const policy = await testAgent
        .post(`/api/v1/workspaces/${workspaceId}/sla-policies`)
        .set("X-CSRF-Token", csrf)
        .send({ name: "Production SLA", targets });
      assert.equal(policy.status, 201);
      await testAgent
        .patch(
          `/api/v1/workspaces/${workspaceId}/sla-policies/${policy.body.policy.id}`,
        )
        .set("X-CSRF-Token", csrf)
        .send({ isActive: false });
      const invitation = await testAgent
        .post(`/api/v1/workspaces/${workspaceId}/invitations`)
        .set("X-CSRF-Token", csrf)
        .send({ email: runEmail("phase6-agent") });
      assert.equal(invitation.status, 201);
      const events = await AuditEvent.find({ workspaceId }).lean();
      assert.deepEqual(
        new Set(events.map((event) => event.action)),
        new Set([
          "WORKSPACE_CREATED",
          "SLA_POLICY_CREATED",
          "SLA_POLICY_DEACTIVATED",
          "AGENT_INVITED",
        ]),
      );
      assert.equal(
        events.every(
          (event) =>
            event.actorId.equals(admin._id) &&
            !("token" in event) &&
            !("password" in event),
        ),
        true,
      );
    });
  },
);
