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
  throw new Error("Phase 2 tests require supportdesk_test.");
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
  assert.equal(login.status, 200);
  return { user, membership, agent, csrf: login.body.csrfToken as string };
}

const mutate = (
  actor: Awaited<ReturnType<typeof identity>>,
  method: "post" | "patch",
  path: string,
  body: unknown,
) =>
  actor.agent[method](path)
    .set("X-CSRF-Token", actor.csrf)
    .send(body)
    .timeout({ response: 10_000, deadline: 15_000 });

describe("Phase 2 ticket integration", { concurrency: false }, () => {
  let workspaceA: InstanceType<typeof Workspace>;
  let workspaceB: InstanceType<typeof Workspace>;
  let admin: Awaited<ReturnType<typeof identity>>;
  let agent: Awaited<ReturnType<typeof identity>>;
  let otherAgent: Awaited<ReturnType<typeof identity>>;
  let customer: Awaited<ReturnType<typeof identity>>;
  let otherCustomer: Awaited<ReturnType<typeof identity>>;
  let categoryId: string;

  before(async () => {
    await mongoose.connect(uri.toString());
    await cleanup();
    const owner = await User.create({
      name: "Owner",
      email: "owner@example.test",
      passwordHash: await hashPassword(password),
      emailVerifiedAt: new Date(),
    });
    workspaceA = await Workspace.create({
      name: "Workspace A",
      slug: "phase2-a",
      createdBy: owner._id,
    });
    workspaceB = await Workspace.create({
      name: "Workspace B",
      slug: "phase2-b",
      createdBy: owner._id,
    });
    admin = await identity("admin@phase2.test", "admin", workspaceA._id);
    agent = await identity("agent@phase2.test", "agent", workspaceA._id);
    otherAgent = await identity(
      "other-agent@phase2.test",
      "agent",
      workspaceA._id,
    );
    customer = await identity(
      "customer@phase2.test",
      "customer",
      workspaceA._id,
    );
    otherCustomer = await identity(
      "other-customer@phase2.test",
      "customer",
      workspaceA._id,
    );
  });

  after(async () => {
    await cleanup();
    await mongoose.disconnect();
  });

  it("enforces category management, normalization, active visibility, and workspace scope", async () => {
    const created = await mutate(
      admin,
      "post",
      `/api/v1/workspaces/${workspaceA.id}/categories`,
      { name: "  Billing   Support " },
    );
    assert.equal(created.status, 201);
    categoryId = created.body.category.id;
    assert.equal(created.body.category.name, "Billing Support");
    assert.equal(
      (
        await mutate(
          admin,
          "post",
          `/api/v1/workspaces/${workspaceA.id}/categories`,
          { name: "billing support" },
        )
      ).status,
      409,
    );
    const foreignAdmin = await identity(
      "foreign-admin@phase2.test",
      "admin",
      workspaceB._id,
    );
    assert.equal(
      (
        await mutate(
          foreignAdmin,
          "post",
          `/api/v1/workspaces/${workspaceB.id}/categories`,
          { name: "Billing Support" },
        )
      ).status,
      201,
    );
    assert.equal(
      (
        await mutate(
          agent,
          "post",
          `/api/v1/workspaces/${workspaceA.id}/categories`,
          { name: "Forbidden" },
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await mutate(
          customer,
          "patch",
          `/api/v1/workspaces/${workspaceA.id}/categories/${categoryId}`,
          { isActive: false },
        )
      ).status,
      403,
    );
    const deactivated = await mutate(
      admin,
      "patch",
      `/api/v1/workspaces/${workspaceA.id}/categories/${categoryId}`,
      { name: "Accounts", isActive: false },
    );
    assert.equal(deactivated.status, 200);
    assert.equal(
      (
        await customer.agent.get(
          `/api/v1/workspaces/${workspaceA.id}/categories`,
        )
      ).body.categories.length,
      0,
    );
    assert.equal(
      (await admin.agent.get(`/api/v1/workspaces/${workspaceA.id}/categories`))
        .body.categories[0].isActive,
      false,
    );
    assert.equal(
      (
        await mutate(
          admin,
          "patch",
          `/api/v1/workspaces/${workspaceA.id}/categories/${categoryId}`,
          { isActive: true },
        )
      ).status,
      200,
    );
    const second = await mutate(
      admin,
      "post",
      `/api/v1/workspaces/${workspaceA.id}/categories`,
      { name: "Technical" },
    );
    assert.equal(second.status, 201);
    assert.equal(
      (
        await mutate(
          admin,
          "patch",
          `/api/v1/workspaces/${workspaceA.id}/categories/${second.body.category.id}`,
          { name: " accounts " },
        )
      ).status,
      409,
    );
    await mutate(
      admin,
      "patch",
      `/api/v1/workspaces/${workspaceA.id}/categories/${second.body.category.id}`,
      { isActive: false },
    );
  });

  it("creates customer and admin tickets with atomic unique numbers and protected defaults", async () => {
    const payload = {
      subject: "Billing page failure",
      description: "The billing page shows an unexpected validation failure.",
      categoryId,
      priority: "Urgent",
      customerId: otherCustomer.membership.id,
    };
    const created = await mutate(
      customer,
      "post",
      `/api/v1/workspaces/${workspaceA.id}/tickets`,
      payload,
    );
    assert.equal(created.status, 201);
    assert.equal(created.body.ticket.priority, "Medium");
    assert.equal(created.body.ticket.status, "Open");
    assert.equal(created.body.ticket.assignee, undefined);
    const storedTicket = await Ticket.findById(created.body.ticket.id).orFail();
    assert.equal(storedTicket.assigneeId, null);
    assert.equal(storedTicket.customerId.toString(), customer.membership.id);
    const adminCreated = await mutate(
      admin,
      "post",
      `/api/v1/workspaces/${workspaceA.id}/tickets`,
      { ...payload, customerId: otherCustomer.membership.id },
    );
    assert.equal(adminCreated.status, 201);
    const concurrent = await Promise.all(
      [1, 2, 3].map((n) =>
        mutate(
          customer,
          "post",
          `/api/v1/workspaces/${workspaceA.id}/tickets`,
          { ...payload, subject: `Concurrent ${n}` },
        ),
      ),
    );
    assert.equal(
      concurrent.every((response) => response.status === 201),
      true,
    );
    assert.equal(
      new Set(concurrent.map((response) => response.body.ticket.ticketNumber))
        .size,
      3,
    );
    assert.equal(await TicketActivity.countDocuments({ type: "created" }), 5);
    const categories = await admin.agent.get(
      `/api/v1/workspaces/${workspaceA.id}/categories`,
    );
    assert.equal(
      categories.body.categories.find(
        (category: { name: string }) => category.name === "Accounts",
      ).ticketCount,
      5,
    );
    await mutate(
      admin,
      "patch",
      `/api/v1/workspaces/${workspaceA.id}/categories/${categoryId}`,
      { isActive: false },
    );
    assert.ok(await Ticket.findById(created.body.ticket.id));
    assert.equal(
      (
        await mutate(
          customer,
          "post",
          `/api/v1/workspaces/${workspaceA.id}/tickets`,
          payload,
        )
      ).status,
      400,
    );
    await mutate(
      admin,
      "patch",
      `/api/v1/workspaces/${workspaceA.id}/categories/${categoryId}`,
      { isActive: true },
    );
  });

  it("enforces listing, detail, assignment, priority, pagination, and tenant visibility", async () => {
    const ticket = await Ticket.findOne({
      customerId: customer.membership._id,
      assigneeId: null,
    }).orFail();
    assert.equal(
      (
        await agent.agent.get(
          `/api/v1/workspaces/${workspaceA.id}/tickets/${ticket.id}`,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await mutate(
          admin,
          "patch",
          `/api/v1/workspaces/${workspaceA.id}/tickets/${ticket.id}/assignment`,
          { assigneeId: agent.membership.id },
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await agent.agent.get(
          `/api/v1/workspaces/${workspaceA.id}/tickets/${ticket.id}`,
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await otherAgent.agent.get(
          `/api/v1/workspaces/${workspaceA.id}/tickets/${ticket.id}`,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await otherCustomer.agent.get(
          `/api/v1/workspaces/${workspaceA.id}/tickets/${ticket.id}`,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await mutate(
          agent,
          "patch",
          `/api/v1/workspaces/${workspaceA.id}/tickets/${ticket.id}/assignment`,
          { assigneeId: null },
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await mutate(
          customer,
          "patch",
          `/api/v1/workspaces/${workspaceA.id}/tickets/${ticket.id}/priority`,
          { priority: "High" },
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await mutate(
          agent,
          "patch",
          `/api/v1/workspaces/${workspaceA.id}/tickets/${ticket.id}/priority`,
          { priority: "High" },
        )
      ).status,
      200,
    );
    const activityCount = await TicketActivity.countDocuments({
      ticketId: ticket._id,
      type: "priority_changed",
    });
    await mutate(
      agent,
      "patch",
      `/api/v1/workspaces/${workspaceA.id}/tickets/${ticket.id}/priority`,
      { priority: "High" },
    );
    assert.equal(
      await TicketActivity.countDocuments({
        ticketId: ticket._id,
        type: "priority_changed",
      }),
      activityCount,
    );
    const listing = await admin.agent
      .get(`/api/v1/workspaces/${workspaceA.id}/tickets`)
      .query({
        priority: "High",
        search: "Billing",
        page: 1,
        limit: 1,
        sort: "priority-high",
      });
    assert.equal(listing.status, 200);
    assert.equal(listing.body.pagination.limit, 1);
    assert.ok(listing.body.pagination.total >= 1);
    assert.equal(
      (
        await agent.agent.get(`/api/v1/workspaces/${workspaceA.id}/tickets`)
      ).body.tickets.every(
        (item: { assignee: { _id?: string } | string }) =>
          String((item.assignee as { _id?: string })._id ?? item.assignee) ===
          agent.membership.id,
      ),
      true,
    );
    const foreign = await Ticket.create({
      workspaceId: workspaceB._id,
      ticketNumber: 1,
      subject: "Foreign ticket",
      description: "This ticket belongs to another isolated workspace.",
      categoryId: new mongoose.Types.ObjectId(),
      customerId: new mongoose.Types.ObjectId(),
    });
    assert.equal(
      (
        await admin.agent.get(
          `/api/v1/workspaces/${workspaceA.id}/tickets/${foreign.id}`,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await mutate(
          admin,
          "patch",
          `/api/v1/workspaces/${workspaceA.id}/tickets/${ticket.id}/assignment`,
          { assigneeId: null },
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await agent.agent.get(
          `/api/v1/workspaces/${workspaceA.id}/tickets/${ticket.id}`,
        )
      ).status,
      404,
    );
  });

  it("enforces every approved status transition, reasons, reopening, terminal closure, and concurrency", async () => {
    const create = async (subject: string) =>
      mutate(customer, "post", `/api/v1/workspaces/${workspaceA.id}/tickets`, {
        subject,
        description: "A sufficiently detailed transition test description.",
        categoryId,
      });
    const first = await create("Status path one");
    const id = first.body.ticket.id;
    await mutate(
      admin,
      "patch",
      `/api/v1/workspaces/${workspaceA.id}/tickets/${id}/assignment`,
      { assigneeId: agent.membership.id },
    );
    const status = (
      actor: Awaited<ReturnType<typeof identity>>,
      ticketId: string,
      value: string,
      reason?: string,
    ) =>
      mutate(
        actor,
        "patch",
        `/api/v1/workspaces/${workspaceA.id}/tickets/${ticketId}/status`,
        { status: value, reason },
      );
    assert.equal((await status(agent, id, "Pending")).status, 409);
    assert.equal((await status(agent, id, "In Progress")).status, 200);
    assert.equal((await status(agent, id, "Pending")).status, 400);
    assert.equal(
      (await status(agent, id, "Pending", "Waiting for customer records"))
        .status,
      200,
    );
    assert.equal((await status(agent, id, "In Progress")).status, 200);
    assert.equal((await status(agent, id, "Resolved")).status, 200);
    const assignment = (
      await Ticket.findById(id).orFail()
    ).assigneeId?.toString();
    assert.equal((await status(otherCustomer, id, "In Progress")).status, 404);
    assert.equal((await status(customer, id, "In Progress")).status, 200);
    assert.equal(
      (await Ticket.findById(id).orFail()).assigneeId?.toString(),
      assignment,
    );
    assert.equal((await status(agent, id, "Resolved")).status, 200);
    assert.equal((await status(agent, id, "Closed")).status, 409);
    assert.equal((await status(admin, id, "Closed")).status, 200);
    assert.equal((await status(admin, id, "In Progress")).status, 409);
    assert.equal((await status(customer, id, "In Progress")).status, 409);

    const second = await create("Status path two");
    await mutate(
      admin,
      "patch",
      `/api/v1/workspaces/${workspaceA.id}/tickets/${second.body.ticket.id}/assignment`,
      { assigneeId: agent.membership.id },
    );
    await status(agent, second.body.ticket.id, "In Progress");
    await status(
      agent,
      second.body.ticket.id,
      "Pending",
      "Awaiting external confirmation",
    );
    assert.equal(
      (await status(agent, second.body.ticket.id, "Resolved")).status,
      200,
    );
    assert.ok(
      await TicketActivity.findOne({
        ticketId: second.body.ticket.id,
        toValue: "Pending",
        reason: "Awaiting external confirmation",
      }),
    );

    const concurrent = await create("Concurrent status");
    const concurrentId = concurrent.body.ticket.id;
    await mutate(
      admin,
      "patch",
      `/api/v1/workspaces/${workspaceA.id}/tickets/${concurrentId}/assignment`,
      { assigneeId: agent.membership.id },
    );
    const results = await Promise.all([
      status(agent, concurrentId, "In Progress"),
      status(admin, concurrentId, "In Progress"),
    ]);
    assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
    assert.equal(
      await TicketActivity.countDocuments({
        ticketId: concurrentId,
        type: "status_changed",
      }),
      1,
    );
  });
});
