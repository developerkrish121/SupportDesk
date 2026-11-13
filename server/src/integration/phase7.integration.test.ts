import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import dotenv from "dotenv";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../app.js";
import { parseEnvironment } from "../config/env.js";
import { Attachment } from "../models/attachment.js";
import { Category } from "../models/category.js";
import { Membership } from "../models/membership.js";
import { Message } from "../models/message.js";
import { Session } from "../models/session.js";
import { Ticket } from "../models/ticket.js";
import { User } from "../models/user.js";
import { Workspace } from "../models/workspace.js";
import { MemoryAttachmentStorage } from "../services/attachment-storage.js";
import { hashPassword } from "../utils/security.js";

dotenv.config({ path: ".env", quiet: true });
dotenv.config({ path: ".env.test", override: true, quiet: true });
if (
  process.env.TEST_DATABASE_NAME !== "supportdesk_test" ||
  !process.env.MONGODB_URI
)
  throw new Error("Phase 7 tests require supportdesk_test.");
const uri = new URL(process.env.MONGODB_URI);
uri.pathname = "/supportdesk_test";
const environment = parseEnvironment({
  ...process.env,
  MONGODB_URI: uri.toString(),
  ATTACHMENT_STORAGE_PROVIDER: undefined,
});
const storage = new MemoryAttachmentStorage();
const app = createApp(environment, storage);
const password = "StrongPassword123";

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

describe("Phase 7 private attachments", { concurrency: false }, () => {
  let workspace: InstanceType<typeof Workspace>;
  let otherWorkspace: InstanceType<typeof Workspace>;
  let admin: Awaited<ReturnType<typeof identity>>;
  let agent: Awaited<ReturnType<typeof identity>>;
  let unassigned: Awaited<ReturnType<typeof identity>>;
  let customer: Awaited<ReturnType<typeof identity>>;
  let outsider: Awaited<ReturnType<typeof identity>>;
  let ticket: InstanceType<typeof Ticket>;

  before(async () => {
    await mongoose.connect(uri.toString());
    if (mongoose.connection.name !== "supportdesk_test")
      throw new Error("Unsafe test database.");
    await Promise.all([
      Attachment.deleteMany({}),
      Message.deleteMany({}),
      Ticket.deleteMany({}),
      Membership.deleteMany({}),
      Workspace.deleteMany({}),
      Session.deleteMany({}),
      User.deleteMany({}),
      Category.deleteMany({}),
    ]);
    const seed = await User.create({
      name: "Seed",
      email: "phase7-seed@example.test",
      passwordHash: await hashPassword(password),
      emailVerifiedAt: new Date(),
    });
    workspace = await Workspace.create({
      name: "Phase 7",
      slug: "phase7",
      createdBy: seed._id,
    });
    otherWorkspace = await Workspace.create({
      name: "Other",
      slug: "phase7-other",
      createdBy: seed._id,
    });
    admin = await identity("phase7-admin@example.test", "admin", workspace._id);
    agent = await identity("phase7-agent@example.test", "agent", workspace._id);
    unassigned = await identity(
      "phase7-unassigned@example.test",
      "agent",
      workspace._id,
    );
    customer = await identity(
      "phase7-customer@example.test",
      "customer",
      workspace._id,
    );
    outsider = await identity(
      "phase7-outsider@example.test",
      "admin",
      otherWorkspace._id,
    );
    const category = await Category.create({
      workspaceId: workspace._id,
      name: "Files",
      normalizedName: "files",
    });
    ticket = await Ticket.create({
      workspaceId: workspace._id,
      ticketNumber: 700,
      subject: "Attachments",
      description: "Private attachment integration.",
      categoryId: category._id,
      customerId: customer.membership._id,
      assigneeId: agent.membership._id,
    });
  });

  after(async () => {
    if (mongoose.connection.name !== "supportdesk_test")
      throw new Error("Unsafe cleanup database.");
    await Promise.all([
      Attachment.deleteMany({}),
      Message.deleteMany({}),
      Ticket.deleteMany({}),
      Membership.deleteMany({}),
      Workspace.deleteMany({}),
      Session.deleteMany({}),
      User.deleteMany({}),
      Category.deleteMany({}),
    ]);
    await mongoose.disconnect();
  });

  function upload(
    actor: typeof customer,
    type = "PUBLIC_REPLY",
    name = "evidence.txt",
    body = Buffer.from("private evidence"),
  ) {
    return actor.agent
      .post(`/api/v1/workspaces/${workspace.id}/tickets/${ticket.id}/messages`)
      .set("X-CSRF-Token", actor.csrf)
      .field("type", type)
      .field("body", "Message with file")
      .attach("attachments", body, {
        filename: name,
        contentType: "text/plain",
      });
  }

  it("requires authentication and CSRF and rejects invalid uploads", async () => {
    assert.equal(
      (
        await request(app)
          .post(
            `/api/v1/workspaces/${workspace.id}/tickets/${ticket.id}/messages`,
          )
          .field("type", "PUBLIC_REPLY")
          .field("body", "No auth")
          .attach("attachments", Buffer.from("x"), {
            filename: "x.txt",
            contentType: "text/plain",
          })
      ).status,
      401,
    );
    assert.equal(
      (
        await customer.agent
          .post(
            `/api/v1/workspaces/${workspace.id}/tickets/${ticket.id}/messages`,
          )
          .field("type", "PUBLIC_REPLY")
          .field("body", "No csrf")
      ).status,
      403,
    );
    assert.equal(
      (
        await upload(
          customer,
          "PUBLIC_REPLY",
          "fake.pdf",
          Buffer.from("not pdf"),
        )
      ).status,
      400,
    );
    let tooMany = customer.agent
      .post(`/api/v1/workspaces/${workspace.id}/tickets/${ticket.id}/messages`)
      .set("X-CSRF-Token", customer.csrf)
      .field("type", "PUBLIC_REPLY")
      .field("body", "Too many");
    for (let index = 0; index < 6; index++)
      tooMany = tooMany.attach("attachments", Buffer.from("x"), {
        filename: `${index}.txt`,
        contentType: "text/plain",
      });
    assert.equal((await tooMany).status, 400);
    assert.equal(
      (
        await upload(
          customer,
          "PUBLIC_REPLY",
          "too-large.txt",
          Buffer.alloc(5 * 1024 * 1024 + 1, 97),
        )
      ).status,
      400,
    );
  });

  it("creates private metadata and returns authorized message attachments without storage keys", async () => {
    const created = await upload(customer);
    assert.equal(created.status, 201);
    assert.equal(created.body.message.attachments.length, 1);
    assert.equal("storageKey" in created.body.message.attachments[0], false);
    const attachmentId = created.body.message.attachments[0].id;
    const download = await customer.agent.get(
      `/api/v1/workspaces/${workspace.id}/tickets/${ticket.id}/messages/attachments/${attachmentId}`,
    );
    assert.equal(download.status, 200);
    assert.equal(download.headers["x-content-type-options"], "nosniff");
    assert.match(download.headers["content-disposition"], /^attachment;/);
    assert.equal(download.text, "private evidence");
    assert.equal(
      (
        await unassigned.agent.get(
          `/api/v1/workspaces/${workspace.id}/tickets/${ticket.id}/messages/attachments/${attachmentId}`,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await outsider.agent.get(
          `/api/v1/workspaces/${workspace.id}/tickets/${ticket.id}/messages/attachments/${attachmentId}`,
        )
      ).status,
      403,
    );
    const stored = await Attachment.findById(attachmentId)
      .select("+storageKey")
      .orFail();
    storage.objects.delete(stored.storageKey);
    assert.equal(
      (
        await customer.agent.get(
          `/api/v1/workspaces/${workspace.id}/tickets/${ticket.id}/messages/attachments/${attachmentId}`,
        )
      ).status,
      404,
    );
  });

  it("keeps internal-note attachments staff-only and preserves assignment scope", async () => {
    assert.equal((await upload(customer, "INTERNAL_NOTE")).status, 403);
    assert.equal((await upload(unassigned)).status, 404);
    const created = await upload(agent, "INTERNAL_NOTE");
    assert.equal(created.status, 201);
    const attachmentId = created.body.message.attachments[0].id;
    assert.equal(
      (
        await customer.agent.get(
          `/api/v1/workspaces/${workspace.id}/tickets/${ticket.id}/messages/attachments/${attachmentId}`,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await admin.agent.get(
          `/api/v1/workspaces/${workspace.id}/tickets/${ticket.id}/messages/attachments/${attachmentId}`,
        )
      ).status,
      200,
    );
    const customerHistory = await customer.agent.get(
      `/api/v1/workspaces/${workspace.id}/tickets/${ticket.id}/messages`,
    );
    assert.equal(
      customerHistory.body.messages.some(
        (message: { type: string }) => message.type === "INTERNAL_NOTE",
      ),
      false,
    );
  });

  it("preserves terminal and atomic reopening behavior with attachments", async () => {
    await Ticket.updateOne({ _id: ticket._id }, { status: "Resolved" });
    const reopened = await upload(customer);
    assert.equal(reopened.status, 201);
    assert.equal(reopened.body.ticket.status, "In Progress");
    await Ticket.updateOne({ _id: ticket._id }, { status: "Closed" });
    assert.equal((await upload(customer)).status, 409);
  });

  it("fails safely when storage is not configured and rejects malformed multipart", async () => {
    await Ticket.updateOne({ _id: ticket._id }, { status: "Open" });
    const disabledApp = createApp(environment);
    const disabledAgent = request.agent(disabledApp);
    const login = await disabledAgent
      .post("/api/v1/auth/login")
      .send({ email: "phase7-customer@example.test", password });
    const count = await Message.countDocuments({ ticketId: ticket._id });
    const unavailable = await disabledAgent
      .post(`/api/v1/workspaces/${workspace.id}/tickets/${ticket.id}/messages`)
      .set("X-CSRF-Token", login.body.csrfToken)
      .field("type", "PUBLIC_REPLY")
      .field("body", "Unavailable storage")
      .attach("attachments", Buffer.from("text"), {
        filename: "file.txt",
        contentType: "text/plain",
      });
    assert.equal(unavailable.status, 503);
    assert.equal(await Message.countDocuments({ ticketId: ticket._id }), count);
    const malformed = await customer.agent
      .post(`/api/v1/workspaces/${workspace.id}/tickets/${ticket.id}/messages`)
      .set("X-CSRF-Token", customer.csrf)
      .set("Content-Type", "multipart/form-data")
      .send("broken");
    assert.equal(malformed.status, 400);

    class FailsSecondUpload extends MemoryAttachmentStorage {
      attempts = 0;
      override async put(key: string, body: Buffer) {
        this.attempts += 1;
        if (this.attempts === 2) throw new Error("simulated provider failure");
        await super.put(key, body);
      }
    }
    const failingStorage = new FailsSecondUpload();
    const failingApp = createApp(environment, failingStorage);
    const failingAgent = request.agent(failingApp);
    const failingLogin = await failingAgent.post("/api/v1/auth/login").send({
      email: "phase7-customer@example.test",
      password,
    });
    const partialFailure = await failingAgent
      .post(`/api/v1/workspaces/${workspace.id}/tickets/${ticket.id}/messages`)
      .set("X-CSRF-Token", failingLogin.body.csrfToken)
      .field("type", "PUBLIC_REPLY")
      .field("body", "Partial upload cleanup")
      .attach("attachments", Buffer.from("first"), {
        filename: "first.txt",
        contentType: "text/plain",
      })
      .attach("attachments", Buffer.from("second"), {
        filename: "second.txt",
        contentType: "text/plain",
      });
    assert.equal(partialFailure.status, 503);
    assert.equal(failingStorage.objects.size, 0);
  });

  it("removes uploaded objects when database persistence fails", async () => {
    const cleanupStorage = new MemoryAttachmentStorage();
    const cleanupApp = createApp(environment, cleanupStorage);
    const cleanupAgent = request.agent(cleanupApp);
    const login = await cleanupAgent
      .post("/api/v1/auth/login")
      .send({ email: "phase7-customer@example.test", password });
    const original = Attachment.insertMany;
    Attachment.insertMany = (async () => {
      throw new Error("simulated database failure");
    }) as typeof Attachment.insertMany;
    try {
      const failed = await cleanupAgent
        .post(
          `/api/v1/workspaces/${workspace.id}/tickets/${ticket.id}/messages`,
        )
        .set("X-CSRF-Token", login.body.csrfToken)
        .field("type", "PUBLIC_REPLY")
        .field("body", "Database failure cleanup")
        .attach("attachments", Buffer.from("orphan candidate"), {
          filename: "cleanup.txt",
          contentType: "text/plain",
        });
      assert.equal(failed.status, 500);
      assert.equal(cleanupStorage.objects.size, 0);
    } finally {
      Attachment.insertMany = original;
    }
  });
});
