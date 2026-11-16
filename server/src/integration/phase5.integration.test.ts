import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import dotenv from "dotenv";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../app.js";
import { parseEnvironment } from "../config/env.js";
import { Category } from "../models/category.js";
import { Feedback } from "../models/feedback.js";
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
import { hashPassword } from "../utils/security.js";

dotenv.config({ path: ".env", quiet: true });
dotenv.config({ path: ".env.test", override: true, quiet: true });
if (
  process.env.TEST_DATABASE_NAME !== "supportdesk_test" ||
  !process.env.MONGODB_URI
)
  throw new Error("Phase 5 tests require supportdesk_test.");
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
    Feedback.deleteMany({}),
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
  await agent.post("/api/v1/auth/login").send({ email, password });
  return { user, membership, agent };
}

describe("Phase 5 dashboard integration", { concurrency: false }, () => {
  let workspace: InstanceType<typeof Workspace>;
  let emptyWorkspace: InstanceType<typeof Workspace>;
  let admin: Awaited<ReturnType<typeof identity>>;
  let emptyAdmin: Awaited<ReturnType<typeof identity>>;
  let agent: Awaited<ReturnType<typeof identity>>;
  let otherAgent: Awaited<ReturnType<typeof identity>>;
  let customer: Awaited<ReturnType<typeof identity>>;
  let fixtureCreatedAt: Date;

  before(async () => {
    await mongoose.connect(uri.toString());
    await cleanup();
    const owner = await User.create({
      name: "Owner",
      email: "phase5-owner@example.test",
      passwordHash: await hashPassword(password),
      emailVerifiedAt: new Date(),
    });
    workspace = await Workspace.create({
      name: "Phase 5",
      slug: "phase5",
      createdBy: owner._id,
    });
    emptyWorkspace = await Workspace.create({
      name: "Empty",
      slug: "phase5-empty",
      createdBy: owner._id,
    });
    admin = await identity("phase5-admin@example.test", "admin", workspace._id);
    emptyAdmin = await identity(
      "phase5-empty-admin@example.test",
      "admin",
      emptyWorkspace._id,
    );
    agent = await identity("phase5-agent@example.test", "agent", workspace._id);
    otherAgent = await identity(
      "phase5-other-agent@example.test",
      "agent",
      workspace._id,
    );
    customer = await identity(
      "phase5-customer@example.test",
      "customer",
      workspace._id,
    );

    const categories = [];
    for (let index = 0; index < 12; index += 1)
      categories.push(
        await Category.create({
          workspaceId: workspace._id,
          name: `Category ${String(index).padStart(2, "0")}`,
          normalizedName: `category-${index}`,
          isActive: index !== 0,
        }),
      );
    const createdAt = new Date(Date.now() - 2 * 86_400_000);
    fixtureCreatedAt = createdAt;
    const tickets = [];
    for (let index = 0; index < 13; index += 1) {
      const assigned =
        index < 3
          ? agent.membership._id
          : index === 3
            ? otherAgent.membership._id
            : null;
      const status = index === 0 ? "Resolved" : index === 1 ? "Closed" : "Open";
      tickets.push(
        await Ticket.create({
          workspaceId: workspace._id,
          ticketNumber: index + 1,
          subject: `Dashboard ticket ${index + 1}`,
          description: "Dashboard integration ticket fixture.",
          categoryId:
            index === 12
              ? new mongoose.Types.ObjectId()
              : categories[index % 12]._id,
          customerId: customer.membership._id,
          assigneeId: assigned,
          priority: index % 2 === 0 ? "High" : "Medium",
          status,
          createdAt,
          updatedAt: new Date(createdAt.getTime() + index * 1000),
          sla:
            index < 3
              ? {
                  tracked: true,
                  policyVersion: 1,
                  priority: "Medium",
                  firstResponseTargetMinutes: 60,
                  resolutionTargetMinutes: 240,
                  firstResponseDeadline: new Date(
                    createdAt.getTime() + 60 * 60_000,
                  ),
                  resolutionDeadline: new Date(
                    createdAt.getTime() + 240 * 60_000,
                  ),
                  firstResponseAt:
                    index === 0
                      ? new Date(createdAt.getTime() + 30 * 60_000)
                      : null,
                  firstResponseOutcome:
                    index === 0 ? "Met" : index === 1 ? "Breached" : "Pending",
                  resolutionCompletedAt:
                    index === 0
                      ? new Date(createdAt.getTime() + 120 * 60_000)
                      : null,
                  resolutionOutcome:
                    index === 0 ? "Met" : index === 1 ? "Breached" : "Pending",
                }
              : { tracked: false },
        }),
      );
    }
    await TicketActivity.insertMany([
      {
        workspaceId: workspace._id,
        ticketId: tickets[0]._id,
        actorId: admin.user._id,
        type: "status_changed",
        fromValue: "In Progress",
        toValue: "Resolved",
        createdAt,
      },
      {
        workspaceId: workspace._id,
        ticketId: tickets[0]._id,
        actorId: customer.user._id,
        type: "reopened",
        fromValue: "Resolved",
        toValue: "In Progress",
        createdAt: new Date(createdAt.getTime() + 1000),
      },
      {
        workspaceId: workspace._id,
        ticketId: tickets[0]._id,
        actorId: admin.user._id,
        type: "status_changed",
        fromValue: "In Progress",
        toValue: "Resolved",
        createdAt: new Date(createdAt.getTime() + 2000),
      },
      {
        workspaceId: workspace._id,
        ticketId: tickets[2]._id,
        actorId: admin.user._id,
        type: "assigned",
        toValue: agent.membership._id,
        createdAt,
      },
      {
        workspaceId: workspace._id,
        ticketId: tickets[1]._id,
        actorId: admin.user._id,
        type: "reassigned",
        fromValue: otherAgent.membership._id,
        toValue: agent.membership._id,
        createdAt: new Date(createdAt.getTime() + 1000),
      },
    ]);
    await Feedback.insertMany([
      {
        workspaceId: workspace._id,
        ticketId: tickets[0]._id,
        customerId: customer.membership._id,
        rating: 5,
        createdAt,
      },
      {
        workspaceId: workspace._id,
        ticketId: tickets[1]._id,
        customerId: customer.membership._id,
        rating: 3,
        createdAt: new Date(createdAt.getTime() + 1000),
      },
    ]);
  });

  after(async () => {
    await cleanup();
    await mongoose.disconnect();
  });

  it("enforces role and workspace isolation", async () => {
    const adminPath = `/api/v1/workspaces/${workspace.id}/dashboard/admin?range=30d`;
    const agentPath = `/api/v1/workspaces/${workspace.id}/dashboard/agent?range=30d`;
    assert.equal((await admin.agent.get(adminPath)).status, 200);
    assert.equal((await agent.agent.get(adminPath)).status, 403);
    assert.equal((await customer.agent.get(adminPath)).status, 403);
    assert.equal((await agent.agent.get(agentPath)).status, 200);
    assert.equal((await admin.agent.get(agentPath)).status, 403);
    assert.equal(
      (
        await admin.agent.get(
          `/api/v1/workspaces/${emptyWorkspace.id}/dashboard/admin?range=30d`,
        )
      ).status,
      403,
    );
  });

  it("validates preset and custom UTC ranges", async () => {
    const path = `/api/v1/workspaces/${workspace.id}/dashboard/admin`;
    assert.equal(
      (await admin.agent.get(path).query({ range: "today" })).status,
      200,
    );
    assert.equal(
      (await admin.agent.get(path).query({ range: "invalid" })).status,
      400,
    );
    assert.equal(
      (await admin.agent.get(path).query({ range: "custom" })).status,
      400,
    );
    assert.equal(
      (
        await admin.agent.get(path).query({
          range: "custom",
          from: "2026-11-10T00:00:00.000Z",
          to: "2026-11-01T00:00:00.000Z",
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await admin.agent.get(path).query({
          range: "custom",
          from: "not-a-date",
          to: new Date().toISOString(),
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await admin.agent.get(path).query({
          range: "custom",
          from: "2025-01-01T00:00:00.000Z",
          to: "2026-11-01T00:00:00.000Z",
        })
      ).status,
      400,
    );
    const included = await admin.agent.get(path).query({
      range: "custom",
      from: fixtureCreatedAt.toISOString(),
      to: new Date(fixtureCreatedAt.getTime() + 1000).toISOString(),
    });
    assert.equal(included.body.summary.ticketsCreated, 13);
    const excluded = await admin.agent.get(path).query({
      range: "custom",
      from: new Date(fixtureCreatedAt.getTime() - 1000).toISOString(),
      to: fixtureCreatedAt.toISOString(),
    });
    assert.equal(excluded.body.summary.ticketsCreated, 0);
  });

  it("returns accurate Admin metrics, category bounds, trends, and SLA data", async () => {
    const result = await admin.agent.get(
      `/api/v1/workspaces/${workspace.id}/dashboard/admin?range=30d`,
    );
    assert.equal(result.status, 200);
    assert.equal(result.body.summary.ticketsCreated, 13);
    assert.equal(result.body.summary.currentBacklog, 11);
    assert.equal(
      result.body.distributions.status.reduce(
        (sum: number, item: { count: number }) => sum + item.count,
        0,
      ),
      13,
    );
    assert.equal(result.body.distributions.category.length, 11);
    assert.equal(result.body.distributions.category.at(-1).name, "Other");
    assert.ok(
      result.body.distributions.category.some(
        (item: { name: string; active: boolean }) =>
          item.name === "Category 00" && item.active === false,
      ),
    );
    assert.equal(
      result.body.trends.resolved.reduce(
        (sum: number, item: { count: number }) => sum + item.count,
        0,
      ),
      2,
    );
    assert.equal(result.body.sla.trackedTickets, 3);
    assert.equal(result.body.sla.untrackedTickets, 10);
    assert.equal(result.body.recentTickets.length, 10);
    assert.equal(result.body.performance.averageFirstResponseMs, 30 * 60_000);
    assert.equal(result.body.performance.averageResolutionMs, 120 * 60_000);
    assert.equal(result.body.performance.completedFirstResponses, 1);
    assert.equal(result.body.performance.completedResolutions, 1);
    assert.equal(result.body.csat.totalResponses, 2);
    assert.equal(result.body.csat.averageRating, 4);
    assert.equal(result.body.csat.positivePercentage, 50);
  });

  it("returns only the Agent's current assignment cohort and assignment events", async () => {
    const result = await agent.agent.get(
      `/api/v1/workspaces/${workspace.id}/dashboard/agent?range=30d&assigneeId=${otherAgent.membership.id}`,
    );
    assert.equal(result.status, 400);
    const clean = await agent.agent.get(
      `/api/v1/workspaces/${workspace.id}/dashboard/agent?range=30d`,
    );
    assert.equal(clean.body.summary.assignedTotal, 3);
    assert.equal(clean.body.summary.actionableTotal, 1);
    assert.equal(clean.body.recentTickets.length, 3);
    assert.equal("category" in clean.body.distributions, false);
    assert.equal(
      clean.body.trends.assignments.reduce(
        (sum: number, item: { count: number }) => sum + item.count,
        0,
      ),
      2,
    );
    assert.equal(clean.body.sla.trackedTickets, 3);
  });

  it("returns bounded empty-state structures", async () => {
    const result = await emptyAdmin.agent.get(
      `/api/v1/workspaces/${emptyWorkspace.id}/dashboard/admin?range=30d`,
    );
    assert.equal(result.status, 200);
    assert.equal(result.body.summary.ticketsCreated, 0);
    assert.equal(result.body.summary.currentBacklog, 0);
    assert.deepEqual(result.body.distributions.status, []);
    assert.equal(result.body.performance.averageFirstResponseMs, null);
    assert.equal(result.body.performance.averageResolutionMs, null);
    assert.equal(result.body.csat.totalResponses, 0);
    assert.equal(result.body.csat.averageRating, null);
    assert.equal(result.body.csat.positivePercentage, null);
    assert.equal(result.body.trends.created.length, 30);
    assert.equal(
      result.body.trends.created.every(
        (item: { count: number }) => item.count === 0,
      ),
      true,
    );
  });
});
