import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import dotenv from "dotenv";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../app.js";
import { parseEnvironment } from "../config/env.js";
import { AuditEvent } from "../models/audit-event.js";
import { Category } from "../models/category.js";
import { EmailToken } from "../models/email-token.js";
import { Invitation } from "../models/invitation.js";
import { Membership } from "../models/membership.js";
import { Message } from "../models/message.js";
import { Notification } from "../models/notification.js";
import { Session } from "../models/session.js";
import { SlaEvent } from "../models/sla-event.js";
import { SlaPolicy } from "../models/sla-policy.js";
import { SlaProcessingFailure } from "../models/sla-processing-failure.js";
import { TicketActivity } from "../models/ticket-activity.js";
import { TicketCounter } from "../models/ticket-counter.js";
import { Ticket } from "../models/ticket.js";
import { User } from "../models/user.js";
import { Workspace } from "../models/workspace.js";
import { hashPassword } from "../utils/security.js";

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

async function cleanup() {
  if (mongoose.connection.name !== "supportdesk_test")
    throw new Error("Refusing cleanup outside supportdesk_test.");
  await Promise.all([
    AuditEvent.deleteMany({}),
    SlaProcessingFailure.deleteMany({}),
    SlaEvent.deleteMany({}),
    SlaPolicy.deleteMany({}),
    Notification.deleteMany({}),
    Message.deleteMany({}),
    TicketActivity.deleteMany({}),
    Ticket.deleteMany({}),
    TicketCounter.deleteMany({}),
    Category.deleteMany({}),
    Invitation.deleteMany({}),
    Membership.deleteMany({}),
    Workspace.deleteMany({}),
    EmailToken.deleteMany({}),
    Session.deleteMany({}),
    User.deleteMany({}),
  ]);
}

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
      await mongoose.connect(uri.toString());
      await cleanup();
      admin = await User.create({
        name: "Phase 6 Admin",
        email: "phase6-admin@example.test",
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
      await cleanup();
      await mongoose.disconnect();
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
            .send({ name: "Blocked", slug: "phase6-blocked" })
        ).status,
        403,
      );
      const created = await testAgent
        .post("/api/v1/workspaces")
        .set("X-CSRF-Token", csrf)
        .send({ name: "Phase 6", slug: "phase6" });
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
        .send({ email: "phase6-agent@example.test" });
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
