import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { MongoServerError } from "mongodb";
import request from "supertest";
import { createApp } from "../app.js";
import { parseEnvironment } from "../config/env.js";
import { EmailToken } from "../models/email-token.js";
import { Invitation } from "../models/invitation.js";
import { Membership } from "../models/membership.js";
import { Session } from "../models/session.js";
import { User } from "../models/user.js";
import { Workspace } from "../models/workspace.js";
import { createToken, hashPassword, hashToken } from "../utils/security.js";
import { TestRunCleanup } from "./test-run-cleanup.js";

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
  EMAIL_PROVIDER_API_KEY: undefined,
  EMAIL_FROM: undefined,
});
const app = createApp(environment);
const providerApp = createApp(
  parseEnvironment({
    ...process.env,
    NODE_ENV: "test",
    MONGODB_URI: testUri.toString(),
    EMAIL_PROVIDER_API_KEY: "configured-for-test",
    EMAIL_FROM: "support@example.test",
  }),
);
const productionApp = createApp(
  parseEnvironment({
    ...process.env,
    NODE_ENV: "production",
    MONGODB_URI: testUri.toString(),
    APP_ORIGIN: "https://supportdesk.example",
    API_ORIGIN: "https://api.supportdesk.example",
    SESSION_SECRET: "production-test-session-secret-over-32-characters",
    TRUST_PROXY_HOPS: "1",
    COOKIE_SAME_SITE: "none",
    EMAIL_PROVIDER_API_KEY: "configured-for-test",
    EMAIL_FROM: "support@example.test",
  }),
);
const password = "StrongPassword123";
const runId = randomUUID().replaceAll("-", "").slice(0, 12);
const runEmail = (identity: string) => `${identity}.${runId}@example.test`;
const runSlug = (identity: string) => `${identity}-${runId}`;
const cleanup = new TestRunCleanup(requiredDatabase);

function tokenFromPreview(preview: string): string {
  const token = new URL(preview).searchParams.get("token");
  if (!token) throw new Error("Development preview did not contain a token.");
  return token;
}

async function register(email: string) {
  return request(app)
    .post("/api/v1/auth/admin/register")
    .send({ name: "Integration User", email, password });
}

async function registerActiveAccount(email: string): Promise<void> {
  const registration = await register(email);
  assert.equal(registration.status, 201);
  assert.equal(registration.body.user.emailVerified, false);
}

async function createLegacyVerification(email: string) {
  const user = await User.create({
    name: "Legacy Unverified User",
    email,
    passwordHash: await hashPassword(password),
  });
  const token = `legacy-${runId}-${createToken()}`;
  await EmailToken.create({
    userId: user._id,
    purpose: "email_verification",
    tokenHash: hashToken(token, environment.SESSION_SECRET!),
    expiresAt: new Date(Date.now() + 60_000),
  });
  return { token, user };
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
    await mongoose.connect(testUri.toString(), { monitorCommands: true });
    assert.equal(mongoose.connection.name, "supportdesk_test");
    cleanup.attach(mongoose.connection.getClient());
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

  it("registers a user and rejects duplicate email and invalid credentials", async () => {
    const email = runEmail("auth");
    const response = await register(email);
    assert.equal(response.status, 201);
    assert.equal(response.body.user.emailVerified, false);
    assert.equal(response.body.user.status, "active");
    assert.equal(response.body.developmentPreview, undefined);
    assert.equal(await User.countDocuments({ email }), 1);
    assert.equal(
      await EmailToken.countDocuments({
        userId: response.body.user.id,
        purpose: "email_verification",
      }),
      0,
    );
    assert.equal((await register(email.toUpperCase())).status, 409);
    assert.equal(
      (
        await request(app)
          .post("/api/v1/auth/login")
          .send({ email, password: "WrongPassword123" })
      ).status,
      401,
    );
    assert.equal(
      (await request(app).post("/api/v1/auth/login").send({ email, password }))
        .status,
      200,
    );
  });

  it("verifies email exactly once and rejects expired tokens", async () => {
    const authToken = (await createLegacyVerification(runEmail("verification")))
      .token;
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

    const expiredToken = (
      await createLegacyVerification(runEmail("expired-verification"))
    ).token;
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
    const email = runEmail("session");
    await registerActiveAccount(email);
    const active = await login(email);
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

    const expired = await login(email);
    const user = await User.findOne({ email }).orFail();
    await Session.updateMany(
      { userId: user._id, revokedAt: null },
      { expiresAt: new Date(0) },
    );
    assert.equal((await expired.agent.get("/api/v1/auth/session")).status, 401);
  });

  it("requires valid CSRF and creates workspace with one admin membership", async () => {
    const email = runEmail("admin-a");
    await registerActiveAccount(email);
    const admin = await login(email);
    assert.equal(
      (
        await admin.agent
          .post("/api/v1/workspaces")
          .set("X-CSRF-Token", "invalid")
          .send({ name: "Rejected", slug: runSlug("rejected") })
      ).status,
      403,
    );
    const workspaceSlug = runSlug("workspace-a");
    const created = await createWorkspace(
      admin.agent,
      admin.csrf,
      workspaceSlug,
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
      (await createWorkspace(admin.agent, admin.csrf, workspaceSlug)).status,
      409,
    );
  });

  it("allows a legacy unverified account to create a workspace", async () => {
    const email = runEmail("unverified");
    await User.create({
      name: "Legacy Unverified Admin",
      email,
      passwordHash: await hashPassword(password),
    });
    const user = await login(email);
    assert.equal(
      (await createWorkspace(user.agent, user.csrf, runSlug("unverified")))
        .status,
      201,
    );
  });

  it("registers an active Customer only in the selected workspace", async () => {
    const workspaceSlug = runSlug("workspace-a");
    const email = runEmail("customer-registration");
    const registration = await request(app)
      .post("/api/v1/auth/customer/register")
      .send({
        workspaceSlug,
        name: "Customer Registration",
        email,
        password,
      });
    assert.equal(registration.status, 201);
    assert.equal(registration.body.workspace.slug, workspaceSlug);
    assert.equal(registration.body.user.emailVerified, false);
    assert.equal(registration.body.user.status, "active");
    assert.equal(registration.body.developmentPreview, undefined);
    const user = await User.findOne({ email }).orFail();
    assert.equal(user.emailVerifiedAt, null);
    const membership = await Membership.findOne({ userId: user._id }).orFail();
    assert.equal(membership.role, "customer");
    assert.equal(
      membership.workspaceId.toString(),
      registration.body.workspace.id,
    );
    assert.equal(
      (await request(app).post("/api/v1/auth/login").send({ email, password }))
        .status,
      200,
    );
  });

  it("grants an existing eligible Customer access without replacing the account", async () => {
    const email = runEmail("existing-unverified-customer");
    const existing = await User.create({
      name: "Existing Customer",
      email,
      passwordHash: await hashPassword(password),
    });
    const response = await request(app)
      .post("/api/v1/auth/customer/register")
      .send({
        workspaceSlug: runSlug("workspace-a"),
        name: "Existing Customer",
        email,
        password,
      });
    assert.equal(response.status, 201);
    assert.equal(response.body.user.id, existing.id);
    assert.equal(response.body.user.emailVerified, false);
    assert.equal(await User.countDocuments({ email }), 1);
    assert.equal(
      await Membership.countDocuments({
        userId: existing._id,
        role: "customer",
      }),
      1,
    );
  });

  it("preserves a deactivated Customer membership and returns a safe conflict", async () => {
    const email = runEmail("deactivated-customer");
    const user = await User.create({
      name: "Deactivated Customer",
      email,
      passwordHash: await hashPassword(password),
    });
    const workspace = await Workspace.findOne({
      slug: runSlug("workspace-a"),
    }).orFail();
    const membership = await Membership.create({
      workspaceId: workspace._id,
      userId: user._id,
      role: "customer",
      status: "deactivated",
    });

    const response = await request(app)
      .post("/api/v1/auth/customer/register")
      .send({
        workspaceSlug: workspace.slug,
        name: user.name,
        email,
        password,
      });

    assert.equal(response.status, 409);
    assert.deepEqual(response.body.error, {
      code: "MEMBERSHIP_DEACTIVATED",
      message:
        "Customer access to this workspace is deactivated. Contact a workspace administrator.",
    });
    assert.equal(
      (await Membership.findById(membership._id).orFail()).status,
      "deactivated",
    );
  });

  it("rolls back a new Customer when membership creation fails", async (context) => {
    const originalCreate = Membership.create;
    context.after(() => {
      Membership.create = originalCreate;
    });
    Membership.create = (async () => {
      throw new Error("simulated membership failure");
    }) as typeof Membership.create;
    const email = runEmail("atomic-customer");

    const response = await request(app)
      .post("/api/v1/auth/customer/register")
      .send({
        workspaceSlug: runSlug("workspace-a"),
        name: "Atomic Customer",
        email,
        password,
      });

    assert.equal(response.status, 500);
    assert.equal(await User.countDocuments({ email }), 0);
  });

  it("normalizes duplicate-email races for Admin and Customer registration", async (context) => {
    const originalCreate = User.create;
    context.after(() => {
      User.create = originalCreate;
    });
    User.create = (async () => {
      throw new MongoServerError({
        message: "duplicate email",
        code: 11000,
        keyPattern: { email: 1 },
        keyValue: { email: "redacted" },
      });
    }) as typeof User.create;

    const admin = await request(app)
      .post("/api/v1/auth/admin/register")
      .send({
        name: "Racing Admin",
        email: runEmail("racing-admin"),
        password,
      });
    const customer = await request(app)
      .post("/api/v1/auth/customer/register")
      .send({
        workspaceSlug: runSlug("workspace-a"),
        name: "Racing Customer",
        email: runEmail("racing-customer"),
        password,
      });

    assert.equal(admin.status, 409);
    assert.equal(admin.body.error.code, "EMAIL_IN_USE");
    assert.equal(customer.status, 409);
    assert.equal(customer.body.error.code, "EMAIL_IN_USE");
  });

  it("registers a Customer without contacting an unavailable email provider", async (context) => {
    const originalFetch = globalThis.fetch;
    context.after(() => {
      globalThis.fetch = originalFetch;
    });
    globalThis.fetch = async () => new Response(null, { status: 403 });
    const email = runEmail("delivery-failure");
    const response = await request(providerApp)
      .post("/api/v1/auth/customer/register")
      .send({
        workspaceSlug: runSlug("workspace-a"),
        name: "Delivery Failure",
        email,
        password,
      });
    assert.equal(response.status, 201);
    const user = await User.findOne({ email }).orFail();
    assert.equal(user.emailVerifiedAt, null);
    assert.equal(await Membership.countDocuments({ userId: user._id }), 1);
    assert.equal(await EmailToken.countDocuments({ userId: user._id }), 0);
  });

  it("registers an Admin without contacting an unavailable email provider", async (context) => {
    const originalFetch = globalThis.fetch;
    context.after(() => {
      globalThis.fetch = originalFetch;
    });
    globalThis.fetch = async () => new Response(null, { status: 403 });
    const email = runEmail("admin-delivery-failure");
    const response = await request(providerApp)
      .post("/api/v1/auth/admin/register")
      .send({
        name: "Admin Delivery Failure",
        email,
        password,
      });
    assert.equal(response.status, 201);
    const user = await User.findOne({ email }).orFail();
    assert.equal(user.emailVerifiedAt, null);
    assert.equal(await EmailToken.countDocuments({ userId: user._id }), 0);
  });

  it("preserves the previous verification token when resend delivery fails", async (context) => {
    const originalFetch = globalThis.fetch;
    context.after(() => {
      globalThis.fetch = originalFetch;
    });
    const email = runEmail("resend-delivery-failure");
    const originalToken = (await createLegacyVerification(email)).token;
    globalThis.fetch = async () => new Response(null, { status: 503 });

    const resend = await request(providerApp)
      .post("/api/v1/auth/email/resend")
      .send({ email });

    assert.equal(resend.status, 200);
    assert.equal(
      resend.body.message,
      "If the account is eligible and email delivery is available, a verification message will be sent.",
    );
    assert.equal(resend.body.developmentPreview, undefined);
    assert.equal(
      (
        await request(app)
          .post("/api/v1/auth/email/verify")
          .send({ token: originalToken })
      ).status,
      200,
    );
  });

  it("atomically replaces verification tokens after resend delivery succeeds", async () => {
    const email = runEmail("successful-token-replacement");
    const originalToken = (await createLegacyVerification(email)).token;
    const resend = await request(app)
      .post("/api/v1/auth/email/resend")
      .send({ email });
    const replacementToken = tokenFromPreview(resend.body.developmentPreview);

    assert.equal(
      (
        await request(app)
          .post("/api/v1/auth/email/verify")
          .send({ token: originalToken })
      ).status,
      400,
    );
    assert.equal(
      (
        await request(app)
          .post("/api/v1/auth/email/verify")
          .send({ token: replacementToken })
      ).status,
      200,
    );
  });

  it("keeps forgot-password responses identical during provider failure", async (context) => {
    const originalFetch = globalThis.fetch;
    context.after(() => {
      globalThis.fetch = originalFetch;
    });
    globalThis.fetch = async () => new Response(null, { status: 503 });

    const existing = await request(providerApp)
      .post("/api/v1/auth/password/forgot")
      .send({ email: runEmail("admin-a") });
    const missing = await request(providerApp)
      .post("/api/v1/auth/password/forgot")
      .send({ email: runEmail("missing-password-account") });

    assert.equal(existing.status, 200);
    assert.equal(missing.status, 200);
    assert.deepEqual(existing.body, missing.body);
    assert.equal(
      existing.body.message,
      "If an account exists and email delivery is available, password reset instructions will be sent.",
    );
    assert.equal(existing.body.developmentPreview, undefined);
  });

  it("maps invitation provider failures to a safe actionable response", async (context) => {
    const originalFetch = globalThis.fetch;
    context.after(() => {
      globalThis.fetch = originalFetch;
    });
    globalThis.fetch = async () => new Response(null, { status: 503 });
    const workspace = await Workspace.findOne({
      slug: runSlug("workspace-a"),
    }).orFail();
    const admin = request.agent(providerApp);
    const loginResponse = await admin
      .post("/api/v1/auth/login")
      .send({ email: runEmail("admin-a"), password });

    const response = await admin
      .post(`/api/v1/workspaces/${workspace.id}/invitations`)
      .set("X-CSRF-Token", loginResponse.body.csrfToken)
      .send({ email: runEmail("failed-invitation-delivery") });

    assert.equal(response.status, 503);
    assert.deepEqual(response.body.error, {
      code: "EMAIL_DELIVERY_FAILED",
      message: "Invitation email could not be sent. Please try again later.",
    });
    const invitation = await Invitation.findOne({
      workspaceId: workspace._id,
      email: runEmail("failed-invitation-delivery"),
    }).orFail();
    assert.ok(invitation.revokedAt);
  });

  it("rejects existing Admin and Agent identities as Customer registrations", async () => {
    const workspaceSlug = runSlug("workspace-a");
    const workspace = await Workspace.findOne({ slug: workspaceSlug }).orFail();
    const agentEmail = runEmail("existing-agent");
    const agent = await User.create({
      name: "Existing Agent",
      email: agentEmail,
      passwordHash: await hashPassword(password),
      emailVerifiedAt: new Date(),
    });
    await Membership.create({
      workspaceId: workspace._id,
      userId: agent._id,
      role: "agent",
    });
    for (const email of [runEmail("admin-a"), agent.email]) {
      const response = await request(app)
        .post("/api/v1/auth/customer/register")
        .send({
          workspaceSlug,
          name: "Duplicate Staff",
          email,
          password,
        });
      assert.equal(response.status, 409);
      assert.equal(response.body.error.code, "EMAIL_IN_USE");
    }
  });

  it("resets passwords and revokes every existing session", async () => {
    const email = runEmail("reset");
    await registerActiveAccount(email);
    const first = await login(email);
    const second = await login(email);
    const forgot = await request(app)
      .post("/api/v1/auth/password/forgot")
      .send({ email });
    const resetToken = tokenFromPreview(forgot.body.developmentPreview);
    const reset = await request(app)
      .post("/api/v1/auth/password/reset")
      .send({ token: resetToken, password: "NewStrongPassword456" });
    assert.equal(reset.status, 200);
    assert.equal((await first.agent.get("/api/v1/auth/session")).status, 401);
    assert.equal((await second.agent.get("/api/v1/auth/session")).status, 401);
    assert.equal(
      (await request(app).post("/api/v1/auth/login").send({ email, password }))
        .status,
      401,
    );
    assert.equal(
      (await login(email, "NewStrongPassword456")).agent ? true : false,
      true,
    );
  });

  it("enforces invitation authorization, email matching, expiry, reuse, and membership uniqueness", async () => {
    const workspaceSlug = runSlug("workspace-a");
    const workspaceA = await Workspace.findOne({
      slug: workspaceSlug,
    }).orFail();
    const admin = await login(runEmail("admin-a"));

    const outsiderEmail = runEmail("outsider");
    const agentEmail = runEmail("agent");
    await registerActiveAccount(outsiderEmail);
    const outsider = await login(outsiderEmail);
    assert.equal(
      (
        await outsider.agent
          .post(`/api/v1/workspaces/${workspaceA.id}/invitations`)
          .set("X-CSRF-Token", outsider.csrf)
          .send({ email: agentEmail })
      ).status,
      403,
    );

    const invitation = await admin.agent
      .post(`/api/v1/workspaces/${workspaceA.id}/invitations`)
      .set("X-CSRF-Token", admin.csrf)
      .send({ email: agentEmail });
    assert.equal(invitation.status, 201);
    assert.equal(invitation.body.emailDelivery, "preview");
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

    const agent = await User.findOne({ email: agentEmail }).orFail();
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
      .send({ email: agentEmail });
    assert.equal(secondInvite.status, 409);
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
      .send({ email: runEmail("expired-agent") });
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

  it("registers a production Customer without sending verification email", async (context) => {
    const originalFetch = globalThis.fetch;
    context.after(() => {
      globalThis.fetch = originalFetch;
    });
    globalThis.fetch = async () => new Response(null, { status: 202 });
    const response = await request(productionApp)
      .post("/api/v1/auth/customer/register")
      .send({
        workspaceSlug: runSlug("workspace-a"),
        name: "Production Customer",
        email: runEmail("production-customer"),
        password,
      });
    assert.equal(response.status, 201);
    assert.equal(response.body.user.emailVerified, false);
    assert.equal(response.body.developmentPreview, undefined);
  });

  it("manages workspace settings, staff roles, removal, and invitation lifecycle safely", async () => {
    const workspaceSlug = runSlug("workspace-a");
    const workspace = await Workspace.findOne({ slug: workspaceSlug }).orFail();
    const admin = await login(runEmail("admin-a"));
    const adminUser = await User.findOne({
      email: runEmail("admin-a"),
    }).orFail();
    const agentUser = await User.findOne({
      email: runEmail("agent"),
    }).orFail();
    const adminMembership = await Membership.findOne({
      workspaceId: workspace._id,
      userId: adminUser._id,
    }).orFail();
    const agentMembership = await Membership.findOne({
      workspaceId: workspace._id,
      userId: agentUser._id,
    }).orFail();

    const details = await admin.agent.get(
      `/api/v1/workspaces/${workspace.id}/administration`,
    );
    assert.equal(details.status, 200);
    assert.equal(details.body.workspace.slug, workspaceSlug);
    assert.ok(details.body.workspace.memberCount >= 2);
    const updated = await admin.agent
      .patch(`/api/v1/workspaces/${workspace.id}`)
      .set("X-CSRF-Token", admin.csrf)
      .send({ name: "Updated Workspace A" });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.workspace.name, "Updated Workspace A");

    assert.equal(
      (
        await admin.agent
          .patch(
            `/api/v1/workspaces/${workspace.id}/members/${adminMembership.id}`,
          )
          .set("X-CSRF-Token", admin.csrf)
          .send({ role: "agent" })
      ).status,
      409,
    );
    assert.equal(
      (
        await admin.agent
          .patch(
            `/api/v1/workspaces/${workspace.id}/members/${agentMembership.id}`,
          )
          .set("X-CSRF-Token", admin.csrf)
          .send({ role: "admin" })
      ).status,
      200,
    );
    assert.equal(
      (
        await admin.agent
          .patch(
            `/api/v1/workspaces/${workspace.id}/members/${agentMembership.id}`,
          )
          .set("X-CSRF-Token", admin.csrf)
          .send({ role: "agent", status: "deactivated" })
      ).status,
      200,
    );
    const agentSession = await login(runEmail("agent"));
    assert.equal(
      (
        await agentSession.agent.get(
          `/api/v1/workspaces/${workspace.id}/members`,
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await admin.agent
          .patch(
            `/api/v1/workspaces/${workspace.id}/members/${agentMembership.id}`,
          )
          .set("X-CSRF-Token", admin.csrf)
          .send({ status: "active" })
      ).status,
      200,
    );

    const created = await admin.agent
      .post(`/api/v1/workspaces/${workspace.id}/invitations`)
      .set("X-CSRF-Token", admin.csrf)
      .send({ email: runEmail("lifecycle-agent") });
    assert.equal(created.status, 201);
    assert.equal(created.body.emailDelivery, "preview");
    const listed = await admin.agent.get(
      `/api/v1/workspaces/${workspace.id}/invitations`,
    );
    assert.equal(listed.status, 200);
    assert.ok(
      listed.body.invitations.some(
        (item: { status: string }) => item.status === "pending",
      ),
    );
    const resent = await admin.agent
      .post(
        `/api/v1/workspaces/${workspace.id}/invitations/${created.body.invitation.id}/resend`,
      )
      .set("X-CSRF-Token", admin.csrf)
      .send({});
    assert.equal(resent.status, 200);
    assert.equal(resent.body.emailDelivery, "preview");
    assert.equal(
      (
        await admin.agent
          .delete(
            `/api/v1/workspaces/${workspace.id}/invitations/${resent.body.invitation.id}`,
          )
          .set("X-CSRF-Token", admin.csrf)
      ).status,
      204,
    );
  });

  it("enforces tenant roles, deactivation, and customer isolation", async () => {
    const workspaceASlug = runSlug("workspace-a");
    const workspaceA = await Workspace.findOne({
      slug: workspaceASlug,
    }).orFail();
    const adminBEmail = runEmail("admin-b");
    await registerActiveAccount(adminBEmail);
    const adminB = await login(adminBEmail);
    const workspaceBSlug = runSlug("workspace-b");
    const workspaceB = await createWorkspace(
      adminB.agent,
      adminB.csrf,
      workspaceBSlug,
    );
    assert.equal(workspaceB.status, 201);
    assert.equal(
      (await adminB.agent.get(`/api/v1/workspaces/${workspaceA.id}/members`))
        .status,
      403,
    );

    const agentEmail = runEmail("agent");
    const agentSession = await login(agentEmail);
    assert.equal(
      (
        await agentSession.agent
          .post(`/api/v1/workspaces/${workspaceA.id}/invitations`)
          .set("X-CSRF-Token", agentSession.csrf)
          .send({ email: runEmail("escalation") })
      ).status,
      403,
    );
    const agent = await User.findOne({ email: agentEmail }).orFail();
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
      email: runEmail("customer"),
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
    const customerSession = await login(runEmail("customer"), customerPassword);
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
