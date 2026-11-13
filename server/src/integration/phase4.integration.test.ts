import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import dotenv from "dotenv";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../app.js";
import { parseEnvironment } from "../config/env.js";
import { Category } from "../models/category.js";
import { AuditEvent } from "../models/audit-event.js";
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
import { evaluateSlaEvents } from "../services/sla.js";
import { hashPassword } from "../utils/security.js";

dotenv.config({ path: ".env", quiet: true });
dotenv.config({ path: ".env.test", override: true, quiet: true });
if (
  process.env.TEST_DATABASE_NAME !== "supportdesk_test" ||
  !process.env.MONGODB_URI
)
  throw new Error("Phase 4 tests require supportdesk_test.");
const uri = new URL(process.env.MONGODB_URI);
uri.pathname = "/supportdesk_test";
const environment = parseEnvironment({
  ...process.env,
  MONGODB_URI: uri.toString(),
});
const app = createApp(environment);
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

async function identity(
  email: string,
  role: "admin" | "agent" | "customer",
  workspaceId: mongoose.Types.ObjectId,
) {
  const user = await User.create({
    name: email.split("@")[0],
    email,
    passwordHash: await hashPassword(password),
    emailVerifiedAt: new Date(),
  });
  const membership = await Membership.create({
    workspaceId,
    userId: user._id,
    role,
    status: "active",
  });
  const agent = request.agent(app);
  const login = await agent
    .post("/api/v1/auth/login")
    .send({ email, password });
  return { user, membership, agent, csrf: login.body.csrfToken as string };
}

const targets = Object.fromEntries(
  ["Low", "Medium", "High", "Urgent"].map((priority) => [
    priority,
    { firstResponseMinutes: 60, resolutionMinutes: 240 },
  ]),
);

describe("Phase 4 SLA integration", { concurrency: false }, () => {
  let workspace: InstanceType<typeof Workspace>;
  let otherWorkspace: InstanceType<typeof Workspace>;
  let admin: Awaited<ReturnType<typeof identity>>;
  let agent: Awaited<ReturnType<typeof identity>>;
  let customer: Awaited<ReturnType<typeof identity>>;
  let category: InstanceType<typeof Category>;
  let policyId: string;
  let snapshottedTicketId: string;

  before(async () => {
    await mongoose.connect(uri.toString());
    await cleanup();
    await Promise.all([
      SlaPolicy.syncIndexes(),
      SlaEvent.syncIndexes(),
      Notification.syncIndexes(),
    ]);
    const owner = await User.create({
      name: "Owner",
      email: "phase4-owner@example.test",
      passwordHash: await hashPassword(password),
      emailVerifiedAt: new Date(),
    });
    workspace = await Workspace.create({
      name: "Phase 4",
      slug: "phase4",
      createdBy: owner._id,
    });
    otherWorkspace = await Workspace.create({
      name: "Other",
      slug: "phase4-other",
      createdBy: owner._id,
    });
    admin = await identity("phase4-admin@example.test", "admin", workspace._id);
    agent = await identity("phase4-agent@example.test", "agent", workspace._id);
    customer = await identity(
      "phase4-customer@example.test",
      "customer",
      workspace._id,
    );
    category = await Category.create({
      workspaceId: workspace._id,
      name: "General",
      normalizedName: "general",
    });
  });

  after(async () => {
    await cleanup();
    await mongoose.disconnect();
  });

  const policyPath = () => `/api/v1/workspaces/${workspace.id}/sla-policies`;
  const createTicket = () =>
    admin.agent
      .post(`/api/v1/workspaces/${workspace.id}/tickets`)
      .set("X-CSRF-Token", admin.csrf)
      .send({
        subject: "SLA ticket",
        description: "Ticket used to verify SLA behavior.",
        categoryId: category.id,
        customerId: customer.membership.id,
      });

  it("enforces Admin-only workspace policy management and versioning", async () => {
    assert.equal((await agent.agent.get(policyPath())).status, 403);
    assert.equal(
      (
        await admin.agent
          .post(policyPath())
          .set("X-CSRF-Token", admin.csrf)
          .send({ name: "Standard", targets })
      ).status,
      201,
    );
    const policies = await admin.agent.get(policyPath());
    policyId = policies.body.policies[0].id;
    assert.equal(
      (
        await admin.agent
          .post(policyPath())
          .set("X-CSRF-Token", admin.csrf)
          .send({ name: "Duplicate active", targets })
      ).status,
      409,
    );
    assert.equal(
      (
        await admin.agent.get(
          `/api/v1/workspaces/${otherWorkspace.id}/sla-policies/${policyId}`,
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await admin.agent
          .patch(`${policyPath()}/${policyId}`)
          .set("X-CSRF-Token", admin.csrf)
          .send({ name: "Standard revised", targets })
      ).body.policy.version,
      2,
    );
    assert.equal(
      await SlaPolicy.countDocuments({
        workspaceId: workspace._id,
        isActive: true,
      }),
      1,
    );
  });

  it("snapshots policy versions and preserves snapshots across policy and priority changes", async () => {
    const created = await createTicket();
    assert.equal(created.status, 201);
    snapshottedTicketId = created.body.ticket.id;
    const stored = await Ticket.findById(snapshottedTicketId).orFail();
    assert.equal(stored.sla.tracked, true);
    assert.equal(stored.sla.policyVersion, 2);
    const deadline = stored.sla.firstResponseDeadline!.getTime();
    await admin.agent
      .patch(`${policyPath()}/${stored.sla.policyId}`)
      .set("X-CSRF-Token", admin.csrf)
      .send({ name: "Standard v3", targets });
    await admin.agent
      .patch(`/api/v1/workspaces/${workspace.id}/tickets/${stored.id}/priority`)
      .set("X-CSRF-Token", admin.csrf)
      .send({ priority: "Urgent" });
    const unchanged = await Ticket.findById(stored._id).orFail();
    assert.equal(unchanged.sla.policyVersion, 2);
    assert.equal(unchanged.sla.priority, "Medium");
    assert.equal(unchanged.sla.firstResponseDeadline!.getTime(), deadline);
    const active = await SlaPolicy.findOne({
      workspaceId: workspace._id,
      isActive: true,
    }).orFail();
    await admin.agent
      .patch(`${policyPath()}/${active.id}`)
      .set("X-CSRF-Token", admin.csrf)
      .send({ isActive: false });
    const untracked = await createTicket();
    assert.equal(untracked.body.ticket.sla.classification, "Not tracked");
    assert.equal(
      (await Ticket.findById(stored._id).orFail()).sla.tracked,
      true,
    );
  });

  it("counts only a first staff public reply and hides SLA from customers", async () => {
    await Ticket.updateOne(
      { _id: snapshottedTicketId },
      { assigneeId: agent.membership._id },
    );
    const path = `/api/v1/workspaces/${workspace.id}/tickets/${snapshottedTicketId}/messages`;
    await customer.agent
      .post(path)
      .set("X-CSRF-Token", customer.csrf)
      .send({ type: "PUBLIC_REPLY", body: "Customer detail" });
    await agent.agent
      .post(path)
      .set("X-CSRF-Token", agent.csrf)
      .send({ type: "INTERNAL_NOTE", body: "Private note" });
    assert.equal(
      (await Ticket.findById(snapshottedTicketId).orFail()).sla.firstResponseAt,
      null,
    );
    await agent.agent
      .post(path)
      .set("X-CSRF-Token", agent.csrf)
      .send({ type: "PUBLIC_REPLY", body: "Staff response" });
    assert.ok(
      (await Ticket.findById(snapshottedTicketId).orFail()).sla.firstResponseAt,
    );
    const customerView = await customer.agent.get(
      `/api/v1/workspaces/${workspace.id}/tickets/${snapshottedTicketId}`,
    );
    assert.equal("sla" in customerView.body.ticket, false);
  });

  it("pauses and resumes resolution without resetting remaining time", async () => {
    await Ticket.updateOne(
      { _id: snapshottedTicketId },
      { status: "In Progress" },
    );
    const resolve = await agent.agent
      .patch(
        `/api/v1/workspaces/${workspace.id}/tickets/${snapshottedTicketId}/status`,
      )
      .set("X-CSRF-Token", agent.csrf)
      .send({ status: "Resolved" });
    assert.equal(resolve.status, 200);
    let stored = await Ticket.findById(snapshottedTicketId).orFail();
    const oldDeadline = stored.sla.resolutionDeadline!.getTime();
    const pausedAt = new Date(Date.now() - 60 * 60_000);
    await Ticket.updateOne(
      { _id: stored._id },
      { $set: { "sla.resolutionPausedAt": pausedAt } },
    );
    const reopen = await customer.agent
      .patch(`/api/v1/workspaces/${workspace.id}/tickets/${stored.id}/status`)
      .set("X-CSRF-Token", customer.csrf)
      .send({ status: "In Progress" });
    assert.equal(reopen.status, 200);
    stored = await Ticket.findById(stored._id).orFail();
    assert.equal(stored.sla.resolutionPausedAt, null);
    assert.ok(
      stored.sla.resolutionDeadline!.getTime() >= oldDeadline + 59 * 60_000,
    );
    assert.ok(stored.sla.totalResolutionPausedMs >= 59 * 60_000);
  });

  it("evaluates warnings and breaches idempotently and reports workspace metrics", async () => {
    const now = new Date();
    await Ticket.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(snapshottedTicketId) },
      {
        $set: {
          createdAt: new Date(now.getTime() - 10 * 60 * 60_000),
          "sla.firstResponseAt": null,
          "sla.firstResponseOutcome": "Pending",
          "sla.firstResponseDeadline": new Date(now.getTime() - 60_000),
          "sla.resolutionDeadline": new Date(now.getTime() - 60_000),
          "sla.resolutionPausedAt": null,
          "sla.resolutionCompletedAt": null,
          "sla.resolutionOutcome": "Pending",
        },
      },
    );
    assert.equal(await Ticket.countDocuments({ "sla.tracked": true }), 1);
    const firstEvaluation = await evaluateSlaEvents(now);
    assert.equal(firstEvaluation.processed, 1);
    await Promise.all([evaluateSlaEvents(now), evaluateSlaEvents(now)]);
    const failures = await SlaProcessingFailure.find({
      resolvedAt: null,
    }).lean();
    assert.equal(failures.length, 0, JSON.stringify(failures));
    assert.equal(
      await SlaEvent.countDocuments({ ticketId: snapshottedTicketId }),
      4,
    );
    assert.equal(
      await Notification.countDocuments({
        ticketId: snapshottedTicketId,
        slaEventId: { $ne: null },
      }),
      8,
    );
    assert.equal(
      await Notification.countDocuments({
        recipientId: customer.user._id,
        slaEventId: { $ne: null },
      }),
      0,
    );
    const report = await admin.agent.get(`${policyPath()}/report`);
    assert.equal(report.status, 200);
    assert.ok(report.body.report.trackedTickets >= 1);
    assert.ok(report.body.report.firstResponseBreached >= 1);
    assert.equal((await agent.agent.get(`${policyPath()}/report`)).status, 403);
  });
});
