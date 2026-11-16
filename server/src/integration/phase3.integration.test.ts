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
import { hashPassword } from "../utils/security.js";

dotenv.config({ path: ".env", quiet: true });
dotenv.config({ path: ".env.test", override: true, quiet: true });
if (
  process.env.TEST_DATABASE_NAME !== "supportdesk_test" ||
  !process.env.MONGODB_URI
)
  throw new Error("Phase 3 tests require supportdesk_test.");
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

describe("Phase 3 conversation integration", { concurrency: false }, () => {
  let workspace: InstanceType<typeof Workspace>;
  let admin: Awaited<ReturnType<typeof identity>>;
  let agent: Awaited<ReturnType<typeof identity>>;
  let otherAgent: Awaited<ReturnType<typeof identity>>;
  let customer: Awaited<ReturnType<typeof identity>>;
  let otherCustomer: Awaited<ReturnType<typeof identity>>;
  let ticket: InstanceType<typeof Ticket>;

  before(async () => {
    await mongoose.connect(uri.toString());
    await cleanup();
    const owner = await User.create({
      name: "Owner",
      email: "phase3-owner@example.test",
      passwordHash: await hashPassword(password),
      emailVerifiedAt: new Date(),
    });
    workspace = await Workspace.create({
      name: "Phase 3",
      slug: "phase3",
      createdBy: owner._id,
    });
    admin = await identity("phase3-admin@example.test", "admin", workspace._id);
    agent = await identity("phase3-agent@example.test", "agent", workspace._id);
    otherAgent = await identity(
      "phase3-other-agent@example.test",
      "agent",
      workspace._id,
    );
    customer = await identity(
      "phase3-customer@example.test",
      "customer",
      workspace._id,
    );
    otherCustomer = await identity(
      "phase3-other-customer@example.test",
      "customer",
      workspace._id,
    );
    const category = await Category.create({
      workspaceId: workspace._id,
      name: "General",
      normalizedName: "general",
    });
    ticket = await Ticket.create({
      workspaceId: workspace._id,
      ticketNumber: 1,
      subject: "Conversation ticket",
      description: "Ticket used for conversation integration testing.",
      categoryId: category._id,
      customerId: customer.membership._id,
      assigneeId: agent.membership._id,
    });
  });

  after(async () => {
    await cleanup();
    await mongoose.disconnect();
  });

  const send = (
    actor: Awaited<ReturnType<typeof identity>>,
    body: unknown,
    ticketId = ticket.id,
  ) =>
    actor.agent
      .post(`/api/v1/workspaces/${workspace.id}/tickets/${ticketId}/messages`)
      .set("X-CSRF-Token", actor.csrf)
      .send(body);

  it("creates public replies and internal notes with server-derived authorship", async () => {
    assert.equal(
      (
        await send(customer, {
          type: "PUBLIC_REPLY",
          body: "Customer reply",
          authorId: otherCustomer.user.id,
        })
      ).status,
      400,
    );
    assert.equal(
      (await send(customer, { type: "PUBLIC_REPLY", body: "Customer reply" }))
        .status,
      201,
    );
    assert.equal(
      (await send(agent, { type: "PUBLIC_REPLY", body: "Agent reply" })).status,
      201,
    );
    assert.equal(
      (await send(admin, { type: "PUBLIC_REPLY", body: "Admin reply" })).status,
      201,
    );
    assert.equal(
      (
        await send(agent, {
          type: "INTERNAL_NOTE",
          body: "Assigned agent note",
        })
      ).status,
      201,
    );
    assert.equal(
      (await send(admin, { type: "INTERNAL_NOTE", body: "Admin note" })).status,
      201,
    );
    assert.equal(
      (await send(customer, { type: "INTERNAL_NOTE", body: "Forbidden note" }))
        .status,
      403,
    );
    assert.equal(
      (
        await send(otherAgent, {
          type: "PUBLIC_REPLY",
          body: "Unauthorized agent",
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await send(otherCustomer, {
          type: "PUBLIC_REPLY",
          body: "Unauthorized customer",
        })
      ).status,
      404,
    );
    assert.equal(
      (await send(customer, { type: "PUBLIC_REPLY", body: "   " })).status,
      400,
    );
    assert.equal(
      (await send(customer, { type: "UNSUPPORTED", body: "Invalid" })).status,
      400,
    );
    assert.equal(await Message.countDocuments({ ticketId: ticket._id }), 5);
  });

  it("filters internal notes from customers and paginates without hidden counts", async () => {
    const customerMessages = await customer.agent
      .get(`/api/v1/workspaces/${workspace.id}/tickets/${ticket.id}/messages`)
      .query({ limit: 2 });
    assert.equal(customerMessages.status, 200);
    assert.equal(
      customerMessages.body.messages.every(
        (message: { type: string }) => message.type === "PUBLIC_REPLY",
      ),
      true,
    );
    assert.equal("total" in customerMessages.body, false);
    const agentMessages = await agent.agent.get(
      `/api/v1/workspaces/${workspace.id}/tickets/${ticket.id}/messages`,
    );
    assert.equal(
      agentMessages.body.messages.some(
        (message: { type: string }) => message.type === "INTERNAL_NOTE",
      ),
      true,
    );
    assert.equal(
      (
        await otherAgent.agent.get(
          `/api/v1/workspaces/${workspace.id}/tickets/${ticket.id}/messages`,
        )
      ).status,
      404,
    );
  });

  it("atomically reopens resolved tickets on customer replies and preserves terminal rules", async () => {
    ticket.status = "Resolved";
    await ticket.save();
    const assignment = ticket.assigneeId?.toString();
    assert.equal(
      (
        await send(agent, {
          type: "PUBLIC_REPLY",
          body: "Staff cannot reply yet",
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await send(admin, {
          type: "INTERNAL_NOTE",
          body: "Resolved internal note",
        })
      ).status,
      201,
    );
    const reopened = await send(customer, {
      type: "PUBLIC_REPLY",
      body: "Customer reopens with details",
    });
    assert.equal(reopened.status, 201);
    const stored = await Ticket.findById(ticket._id).orFail();
    assert.equal(stored.status, "In Progress");
    assert.equal(stored.assigneeId?.toString(), assignment);
    assert.ok(
      await TicketActivity.findOne({
        ticketId: ticket._id,
        type: "reopened",
        actorId: customer.user._id,
      }),
    );
    stored.status = "Closed";
    await stored.save();
    const count = await Message.countDocuments({ ticketId: ticket._id });
    assert.equal(
      (await send(customer, { type: "PUBLIC_REPLY", body: "Closed reply" }))
        .status,
      409,
    );
    assert.equal(
      (await send(admin, { type: "INTERNAL_NOTE", body: "Closed note" }))
        .status,
      409,
    );
    assert.equal(await Message.countDocuments({ ticketId: ticket._id }), count);
  });

  it("creates recipient-scoped notifications and enforces read ownership", async () => {
    const customerNotifications = await customer.agent.get(
      "/api/v1/notifications",
    );
    assert.equal(customerNotifications.status, 200);
    assert.equal(
      customerNotifications.body.notifications.every(
        (item: { type: string }) => item.type === "PUBLIC_REPLY",
      ),
      true,
    );
    assert.ok(customerNotifications.body.unread > 0);
    const agentNotifications = await agent.agent.get("/api/v1/notifications");
    assert.ok(
      agentNotifications.body.notifications.some(
        (item: { type: string }) => item.type === "INTERNAL_NOTE",
      ),
    );
    const notificationId = customerNotifications.body.notifications[0]._id;
    assert.equal(
      (
        await agent.agent
          .patch(`/api/v1/notifications/${notificationId}/read`)
          .set("X-CSRF-Token", agent.csrf)
      ).status,
      404,
    );
    assert.equal(
      (
        await customer.agent
          .patch(`/api/v1/notifications/${notificationId}/read`)
          .set("X-CSRF-Token", customer.csrf)
      ).status,
      200,
    );
    assert.equal(
      (
        await customer.agent
          .patch(`/api/v1/notifications/${notificationId}/unread`)
          .set("X-CSRF-Token", customer.csrf)
      ).body.notification.isRead,
      false,
    );
    const unreadCount = await customer.agent.get(
      "/api/v1/notifications/unread-count",
    );
    assert.equal(unreadCount.status, 200);
    assert.ok(unreadCount.body.unread > 0);
    const readAll = await customer.agent
      .patch("/api/v1/notifications/read-all")
      .set("X-CSRF-Token", customer.csrf);
    assert.equal(readAll.status, 200);
    assert.ok(readAll.body.updated > 0);
    assert.equal(
      (await customer.agent.get("/api/v1/notifications/unread-count")).body
        .unread,
      0,
    );
    assert.equal(
      (
        await customer.agent
          .patch("/api/v1/notifications/not-an-id/unread")
          .set("X-CSRF-Token", customer.csrf)
      ).status,
      400,
    );
    assert.equal(
      await Notification.countDocuments({
        recipientId: customer.user._id,
        type: "INTERNAL_NOTE",
      }),
      0,
    );
    assert.equal(
      await Notification.countDocuments({
        recipientId: {
          $in: [admin.user._id, agent.user._id, customer.user._id],
        },
        messageId: { $exists: true },
      }),
      await Notification.countDocuments({}),
    );
  });
});
