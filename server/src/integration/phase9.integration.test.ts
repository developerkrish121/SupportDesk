import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import dotenv from "dotenv";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../app.js";
import { parseEnvironment } from "../config/env.js";
import { Category } from "../models/category.js";
import { Feedback } from "../models/feedback.js";
import { Membership } from "../models/membership.js";
import { TicketActivity } from "../models/ticket-activity.js";
import { Ticket } from "../models/ticket.js";
import { User } from "../models/user.js";
import { Workspace } from "../models/workspace.js";
import { hashPassword } from "../utils/security.js";
import { TestRunCleanup } from "./test-run-cleanup.js";
dotenv.config({ path: ".env", quiet: true });
dotenv.config({ path: ".env.test", override: true, quiet: true });
if (
  process.env.TEST_DATABASE_NAME !== "supportdesk_test" ||
  !process.env.MONGODB_URI
)
  throw new Error("Phase 9 tests require supportdesk_test.");
const uri = new URL(process.env.MONGODB_URI);
uri.pathname = "/supportdesk_test";
const environment = parseEnvironment({
  ...process.env,
  MONGODB_URI: uri.toString(),
  ATTACHMENT_STORAGE_PROVIDER: undefined,
});
const app = createApp(environment);
const password = "StrongPassword123";
const runId = randomUUID().replaceAll("-", "").slice(0, 12);
const runEmail = (identity: string) => `${identity}.${runId}@example.test`;
const runSlug = (identity: string) => `${identity}-${runId}`;
const cleanup = new TestRunCleanup("supportdesk_test");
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
describe("Phase 9 CSAT integration", { concurrency: false }, () => {
  let workspace: InstanceType<typeof Workspace>;
  let otherWorkspace: InstanceType<typeof Workspace>;
  let admin: Awaited<ReturnType<typeof identity>>;
  let agent: Awaited<ReturnType<typeof identity>>;
  let unassigned: Awaited<ReturnType<typeof identity>>;
  let customer: Awaited<ReturnType<typeof identity>>;
  let otherCustomer: Awaited<ReturnType<typeof identity>>;
  let outsider: Awaited<ReturnType<typeof identity>>;
  let ticket: InstanceType<typeof Ticket>;
  let otherTicket: InstanceType<typeof Ticket>;
  let submittedRating: number;
  before(async () => {
    await mongoose.connect(uri.toString(), { monitorCommands: true });
    assert.equal(mongoose.connection.name, "supportdesk_test");
    cleanup.attach(mongoose.connection.getClient());
    const seed = await User.create({
      name: "Seed",
      email: runEmail("phase9-seed"),
      passwordHash: await hashPassword(password),
      emailVerifiedAt: new Date(),
    });
    workspace = await Workspace.create({
      name: "Phase 9",
      slug: runSlug("phase9"),
      createdBy: seed._id,
    });
    otherWorkspace = await Workspace.create({
      name: "Other",
      slug: runSlug("phase9-other"),
      createdBy: seed._id,
    });
    admin = await identity(runEmail("phase9-admin"), "admin", workspace._id);
    agent = await identity(runEmail("phase9-agent"), "agent", workspace._id);
    unassigned = await identity(
      runEmail("phase9-unassigned"),
      "agent",
      workspace._id,
    );
    customer = await identity(
      runEmail("phase9-customer"),
      "customer",
      workspace._id,
    );
    otherCustomer = await identity(
      runEmail("phase9-othercustomer"),
      "customer",
      workspace._id,
    );
    outsider = await identity(
      runEmail("phase9-outsider"),
      "admin",
      otherWorkspace._id,
    );
    const category = await Category.create({
      workspaceId: workspace._id,
      name: "CSAT",
      normalizedName: "csat",
    });
    ticket = await Ticket.create({
      workspaceId: workspace._id,
      ticketNumber: 900,
      subject: "Resolved support",
      description: "Ticket eligible for customer feedback.",
      categoryId: category._id,
      customerId: customer.membership._id,
      assigneeId: agent.membership._id,
      status: "Resolved",
    });
    otherTicket = await Ticket.create({
      workspaceId: workspace._id,
      ticketNumber: 901,
      subject: "Other customer",
      description: "Owned by another customer membership.",
      categoryId: category._id,
      customerId: otherCustomer.membership._id,
      status: "Resolved",
    });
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
  const submit = (body: unknown, id = ticket.id) =>
    customer.agent
      .post(`/api/v1/workspaces/${workspace.id}/tickets/${id}/feedback`)
      .set("X-CSRF-Token", customer.csrf)
      .send(body);
  it("validates eligibility, ownership, role, CSRF, and immutable uniqueness", async () => {
    assert.equal(
      (
        await request(app)
          .post(
            `/api/v1/workspaces/${workspace.id}/tickets/${ticket.id}/feedback`,
          )
          .send({ rating: 5 })
      ).status,
      401,
    );
    assert.equal(
      (
        await customer.agent
          .post(
            `/api/v1/workspaces/${workspace.id}/tickets/${ticket.id}/feedback`,
          )
          .send({ rating: 5 })
      ).status,
      403,
    );
    assert.equal((await submit({ rating: 0 })).status, 400);
    assert.equal((await submit({ rating: 6 })).status, 400);
    assert.equal((await submit({ rating: 4.5 })).status, 400);
    assert.equal((await submit({ rating: "5" })).status, 400);
    assert.equal((await submit({ rating: 5, comment: "   " })).status, 400);
    assert.equal(
      (await submit({ rating: 5, comment: "x".repeat(2001) })).status,
      400,
    );
    assert.equal((await submit({ rating: 5 }, otherTicket.id)).status, 404);
    assert.equal(
      (
        await agent.agent
          .post(
            `/api/v1/workspaces/${workspace.id}/tickets/${ticket.id}/feedback`,
          )
          .set("X-CSRF-Token", agent.csrf)
          .send({ rating: 5 })
      ).status,
      403,
    );
    await Ticket.updateOne({ _id: ticket._id }, { status: "Open" });
    assert.equal((await submit({ rating: 5 })).status, 409);
    await Ticket.updateOne({ _id: ticket._id }, { status: "Resolved" });
    const [first, second] = await Promise.all([
      submit({ rating: 5, comment: "Excellent support" }),
      submit({ rating: 1 }),
    ]);
    assert.deepEqual([first.status, second.status].sort(), [201, 409]);
    const feedback = await Feedback.findOne({ ticketId: ticket._id }).orFail();
    submittedRating = feedback.rating;
    assert.ok(submittedRating === 1 || submittedRating === 5);
    assert.equal(
      (await Ticket.findById(ticket._id).orFail()).status,
      "Resolved",
    );
    assert.equal(
      await TicketActivity.countDocuments({ ticketId: ticket._id }),
      0,
    );
  });
  it("exposes feedback only through existing authorized ticket scope", async () => {
    assert.equal(
      (
        await customer.agent.get(
          `/api/v1/workspaces/${workspace.id}/tickets/${ticket.id}`,
        )
      ).body.feedback.rating,
      submittedRating,
    );
    assert.equal(
      (
        await agent.agent.get(
          `/api/v1/workspaces/${workspace.id}/tickets/${ticket.id}`,
        )
      ).body.feedback.rating,
      submittedRating,
    );
    assert.equal(
      (
        await admin.agent.get(
          `/api/v1/workspaces/${workspace.id}/tickets/${ticket.id}`,
        )
      ).body.feedback.rating,
      submittedRating,
    );
    assert.equal(
      (
        await unassigned.agent.get(
          `/api/v1/workspaces/${workspace.id}/tickets/${ticket.id}`,
        )
      ).status,
      404,
    );
    await Ticket.updateOne({ _id: ticket._id }, { status: "In Progress" });
    await Ticket.updateOne({ _id: ticket._id }, { status: "Resolved" });
    assert.equal((await submit({ rating: 3 })).status, 409);
  });
  it("returns workspace-scoped Admin analytics and filtered lists", async () => {
    const analytics = await admin.agent
      .get(`/api/v1/workspaces/${workspace.id}/feedback/analytics`)
      .query({ range: "30d" });
    assert.equal(analytics.status, 200);
    assert.equal(analytics.body.summary.totalResponses, 1);
    assert.equal(analytics.body.summary.averageRating, submittedRating);
    assert.equal(
      analytics.body.summary.positivePercentage,
      submittedRating >= 4 ? 100 : 0,
    );
    assert.equal(analytics.body.distribution.length, 5);
    for (const item of analytics.body.distribution)
      assert.equal(item.count, item.rating === submittedRating ? 1 : 0);
    assert.equal(
      (
        await customer.agent.get(
          `/api/v1/workspaces/${workspace.id}/feedback/analytics`,
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await outsider.agent
          .get(`/api/v1/workspaces/${otherWorkspace.id}/feedback/analytics`)
          .query({ range: "30d" })
      ).body.summary.totalResponses,
      0,
    );
    const list = await admin.agent
      .get(`/api/v1/workspaces/${workspace.id}/feedback`)
      .query({ range: "30d", rating: submittedRating, page: 1 });
    assert.equal(list.status, 200);
    assert.equal(list.body.feedback.length, 1);
    assert.equal(list.body.pagination.total, 1);
    const filtered = await admin.agent
      .get(`/api/v1/workspaces/${workspace.id}/feedback`)
      .query({
        range: "30d",
        search: "resolved support",
        status: "Resolved",
        category: ticket.categoryId.toString(),
      });
    assert.equal(filtered.status, 200);
    assert.equal(filtered.body.feedback.length, 1);
    assert.equal(filtered.body.feedback[0].ticket.status, "Resolved");
    assert.equal(filtered.body.feedback[0].ticket.categoryId.name, "CSAT");
    assert.equal(
      (
        await admin.agent
          .get(`/api/v1/workspaces/${workspace.id}/feedback`)
          .query({ range: "30d", search: "does-not-exist" })
      ).body.pagination.total,
      0,
    );
    assert.equal(
      (
        await admin.agent
          .get(`/api/v1/workspaces/${workspace.id}/feedback`)
          .query({ range: "30d", status: "Invalid" })
      ).status,
      400,
    );
  });
});
