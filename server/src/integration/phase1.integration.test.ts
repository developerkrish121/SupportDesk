import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import dotenv from "dotenv";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../app.js";
import { parseEnvironment } from "../config/env.js";
import { EmailToken } from "../models/email-token.js";
import { Category } from "../models/category.js";
import { AuditEvent } from "../models/audit-event.js";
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
import { hashToken } from "../utils/security.js";

dotenv.config({ path: ".env", quiet: true });
dotenv.config({ path: ".env.test", override: true, quiet: true });

const requiredDatabase = process.env.TEST_DATABASE_NAME;
if (requiredDatabase !== "supportdesk_test") {
  throw new Error("Integration cleanup is allowed only for supportdesk_test.");
}
if (!process.env.MONGODB_URI)
  throw new Error("MONGODB_URI is required for integration tests.");

const testUri = new URL(process.env.MONGODB_URI);
testUri.pathname = `/${requiredDatabase}`;
const environment = parseEnvironment({
  ...process.env,
  MONGODB_URI: testUri.toString(),
});
const app = createApp(environment);
const password = "StrongPassword123";

function tokenFromPreview(preview: string): string {
  const token = new URL(preview).searchParams.get("token");
  if (!token) throw new Error("Development preview did not contain a token.");
  return token;
}

async function cleanup(): Promise<void> {
  if (mongoose.connection.name !== "supportdesk_test") {
    throw new Error("Refusing cleanup outside supportdesk_test.");
  }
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

async function register(email: string) {
  return request(app)
    .post("/api/v1/auth/admin/register")
    .send({ name: "Integration User", email, password });
}

async function verifyRegistration(email: string): Promise<string> {
  const registration = await register(email);
  assert.equal(registration.status, 201);
  const token = tokenFromPreview(registration.body.developmentPreview);
  const verification = await request(app)
    .post("/api/v1/auth/email/verify")
    .send({ token });
  assert.equal(verification.status, 200);
  return token;
}

async function login(email: string, loginPassword = password) {
  const agent = request.agent(app);
  const response = await agent
    .post("/api/v1/auth/login")
    .send({ email, password: loginPassword });
  assert.equal(response.status, 200);
  return { agent, csrf: response.body.csrfToken as string };
}

async function createWorkspace(
  agent: request.SuperAgentTest,
  csrf: string,
  slug: string,
) {
  return agent
    .post("/api/v1/workspaces")
    .set("X-CSRF-Token", csrf)
    .send({ name: `Workspace ${slug}`, slug });
}

describe("Phase 1 database integration", { concurrency: false }, () => {
  before(async () => {
    await mongoose.connect(testUri.toString());
    assert.equal(mongoose.connection.name, "supportdesk_test");
    await cleanup();
  });

  after(async () => {
    await cleanup();
    await mongoose.disconnect();
  });

  it("registers a user and rejects duplicate email and invalid credentials", async () => {
    const response = await register("auth@example.test");
    assert.equal(response.status, 201);
    assert.equal(await User.countDocuments({ email: "auth@example.test" }), 1);
    assert.equal((await register("AUTH@example.test")).status, 409);
    assert.equal(
      (
        await request(app)
          .post("/api/v1/auth/login")
          .send({ email: "auth@example.test", password: "WrongPassword123" })
      ).status,
      401,
    );
  });

  it("verifies email exactly once and rejects expired tokens", async () => {
    const authToken = tokenFromPreview(
      (await register("verification@example.test")).body.developmentPreview,
    );
    assert.equal(
      (
        await request(app)
          .post("/api/v1/auth/email/verify")
          .send({ token: authToken })
      ).status,
      200,
    );
    assert.equal(
      (
        await request(app)
          .post("/api/v1/auth/email/verify")
          .send({ token: authToken })
      ).status,
      400,
    );

    const expiredToken = tokenFromPreview(
      (await register("expired-verification@example.test")).body
        .developmentPreview,
    );
    await EmailToken.updateOne(
      { tokenHash: hashToken(expiredToken, environment.SESSION_SECRET!) },
      { expiresAt: new Date(0) },
    );
    assert.equal(
      (
        await request(app)
          .post("/api/v1/auth/email/verify")
          .send({ token: expiredToken })
      ).status,
      400,
    );
  });

  it("creates, validates, expires, logs out, and revokes sessions", async () => {
    await verifyRegistration("session@example.test");
    const active = await login("session@example.test");
    assert.equal((await active.agent.get("/api/v1/auth/session")).status, 200);
    assert.equal(
      (
        await active.agent
          .post("/api/v1/auth/logout")
          .set("X-CSRF-Token", active.csrf)
      ).status,
      204,
    );
    assert.equal((await active.agent.get("/api/v1/auth/session")).status, 401);

    const expired = await login("session@example.test");
    const user = await User.findOne({ email: "session@example.test" }).orFail();
    await Session.updateMany(
      { userId: user._id, revokedAt: null },
      { expiresAt: new Date(0) },
    );
    assert.equal((await expired.agent.get("/api/v1/auth/session")).status, 401);
  });

  it("requires valid CSRF and creates workspace with one admin membership", async () => {
    await verifyRegistration("admin-a@example.test");
    const admin = await login("admin-a@example.test");
    assert.equal(
      (
        await admin.agent
          .post("/api/v1/workspaces")
          .set("X-CSRF-Token", "invalid")
          .send({ name: "Rejected", slug: "rejected" })
      ).status,
      403,
    );
    const created = await createWorkspace(
      admin.agent,
      admin.csrf,
      "workspace-a",
    );
    assert.equal(created.status, 201);
    assert.equal(created.body.membership.role, "admin");
    assert.equal(
      await Membership.countDocuments({
        workspaceId: created.body.workspace.id,
        role: "admin",
      }),
      1,
    );
    assert.equal(
      (await createWorkspace(admin.agent, admin.csrf, "workspace-a")).status,
      409,
    );
  });

  it("prevents unverified workspace creation", async () => {
    await register("unverified@example.test");
    const user = await login("unverified@example.test");
    assert.equal(
      (await createWorkspace(user.agent, user.csrf, "unverified-workspace"))
        .status,
      403,
    );
  });

  it("resets passwords and revokes every existing session", async () => {
    await verifyRegistration("reset@example.test");
    const first = await login("reset@example.test");
    const second = await login("reset@example.test");
    const forgot = await request(app)
      .post("/api/v1/auth/password/forgot")
      .send({ email: "reset@example.test" });
    const resetToken = tokenFromPreview(forgot.body.developmentPreview);
    const reset = await request(app)
      .post("/api/v1/auth/password/reset")
      .send({ token: resetToken, password: "NewStrongPassword456" });
    assert.equal(reset.status, 200);
    assert.equal((await first.agent.get("/api/v1/auth/session")).status, 401);
    assert.equal((await second.agent.get("/api/v1/auth/session")).status, 401);
    assert.equal(
      (
        await request(app)
          .post("/api/v1/auth/login")
          .send({ email: "reset@example.test", password })
      ).status,
      401,
    );
    assert.equal(
      (await login("reset@example.test", "NewStrongPassword456")).agent
        ? true
        : false,
      true,
    );
  });

  it("enforces invitation authorization, email matching, expiry, reuse, and membership uniqueness", async () => {
    const workspaceA = await Workspace.findOne({
      slug: "workspace-a",
    }).orFail();
    const admin = await login("admin-a@example.test");

    await verifyRegistration("outsider@example.test");
    const outsider = await login("outsider@example.test");
    assert.equal(
      (
        await outsider.agent
          .post(`/api/v1/workspaces/${workspaceA.id}/invitations`)
          .set("X-CSRF-Token", outsider.csrf)
          .send({ email: "agent@example.test" })
      ).status,
      403,
    );

    const invitation = await admin.agent
      .post(`/api/v1/workspaces/${workspaceA.id}/invitations`)
      .set("X-CSRF-Token", admin.csrf)
      .send({ email: "agent@example.test" });
    assert.equal(invitation.status, 201);
    const invitationToken = tokenFromPreview(
      invitation.body.developmentPreview,
    );
    assert.equal(
      (
        await outsider.agent
          .post("/api/v1/invitations/accept")
          .set("X-CSRF-Token", outsider.csrf)
          .send({ token: invitationToken })
      ).status,
      403,
    );
    assert.equal(
      (
        await request(app)
          .post("/api/v1/invitations/accept")
          .send({ token: invitationToken, name: "Agent User", password })
      ).status,
      200,
    );
    assert.equal(
      (
        await request(app)
          .post("/api/v1/invitations/accept")
          .send({ token: invitationToken, name: "Agent User", password })
      ).status,
      400,
    );

    const agent = await User.findOne({ email: "agent@example.test" }).orFail();
    assert.equal(
      await Membership.countDocuments({
        workspaceId: workspaceA._id,
        userId: agent._id,
      }),
      1,
    );
    const secondInvite = await admin.agent
      .post(`/api/v1/workspaces/${workspaceA.id}/invitations`)
      .set("X-CSRF-Token", admin.csrf)
      .send({ email: "agent@example.test" });
    const secondToken = tokenFromPreview(secondInvite.body.developmentPreview);
    const agentSession = await login("agent@example.test");
    assert.equal(
      (
        await agentSession.agent
          .post("/api/v1/invitations/accept")
          .set("X-CSRF-Token", agentSession.csrf)
          .send({ token: secondToken })
      ).status,
      200,
    );
    assert.equal(
      await Membership.countDocuments({
        workspaceId: workspaceA._id,
        userId: agent._id,
      }),
      1,
    );

    const expiredInvite = await admin.agent
      .post(`/api/v1/workspaces/${workspaceA.id}/invitations`)
      .set("X-CSRF-Token", admin.csrf)
      .send({ email: "expired-agent@example.test" });
    const expiredToken = tokenFromPreview(
      expiredInvite.body.developmentPreview,
    );
    await Invitation.updateOne(
      { tokenHash: hashToken(expiredToken, environment.SESSION_SECRET!) },
      { expiresAt: new Date(0) },
    );
    assert.equal(
      (
        await request(app)
          .post("/api/v1/invitations/accept")
          .send({ token: expiredToken, name: "Expired Agent", password })
      ).status,
      400,
    );
  });

  it("enforces tenant roles, deactivation, and customer isolation", async () => {
    const workspaceA = await Workspace.findOne({
      slug: "workspace-a",
    }).orFail();
    await verifyRegistration("admin-b@example.test");
    const adminB = await login("admin-b@example.test");
    const workspaceB = await createWorkspace(
      adminB.agent,
      adminB.csrf,
      "workspace-b",
    );
    assert.equal(workspaceB.status, 201);
    assert.equal(
      (await adminB.agent.get(`/api/v1/workspaces/${workspaceA.id}/members`))
        .status,
      403,
    );

    const agentSession = await login("agent@example.test");
    assert.equal(
      (
        await agentSession.agent
          .post(`/api/v1/workspaces/${workspaceA.id}/invitations`)
          .set("X-CSRF-Token", agentSession.csrf)
          .send({ email: "escalation@example.test" })
      ).status,
      403,
    );
    const agent = await User.findOne({ email: "agent@example.test" }).orFail();
    await Membership.updateOne(
      { workspaceId: workspaceA._id, userId: agent._id },
      { status: "deactivated" },
    );
    assert.equal(
      (
        await agentSession.agent.get(
          `/api/v1/workspaces/${workspaceA.id}/members`,
        )
      ).status,
      403,
    );

    const customer = await User.create({
      name: "Customer",
      email: "customer@example.test",
      passwordHash: "not-used",
      emailVerifiedAt: new Date(),
    });
    await Membership.create({
      workspaceId: workspaceB.body.workspace.id,
      userId: customer._id,
      role: "customer",
      status: "active",
    });
    const customerPassword = "CustomerPassword123";
    const { hashPassword } = await import("../utils/security.js");
    customer.passwordHash = await hashPassword(customerPassword);
    await customer.save();
    const customerSession = await login(
      "customer@example.test",
      customerPassword,
    );
    assert.equal(
      (
        await customerSession.agent.get(
          `/api/v1/workspaces/${workspaceA.id}/members`,
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await customerSession.agent.get(
          `/api/v1/workspaces/${workspaceB.body.workspace.id}/members`,
        )
      ).status,
      403,
    );
  });
});
