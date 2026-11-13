import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import dotenv from "dotenv";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../app.js";
import { parseEnvironment } from "../config/env.js";
import { Article } from "../models/article.js";
import { AuditEvent } from "../models/audit-event.js";
import { KbCategory } from "../models/kb-category.js";
import { Membership } from "../models/membership.js";
import { Session } from "../models/session.js";
import { User } from "../models/user.js";
import { Workspace } from "../models/workspace.js";
import { hashPassword } from "../utils/security.js";

dotenv.config({ path: ".env", quiet: true });
dotenv.config({ path: ".env.test", override: true, quiet: true });
if (
  process.env.TEST_DATABASE_NAME !== "supportdesk_test" ||
  !process.env.MONGODB_URI
)
  throw new Error("Phase 8 tests require supportdesk_test.");
const uri = new URL(process.env.MONGODB_URI);
uri.pathname = "/supportdesk_test";
const environment = parseEnvironment({
  ...process.env,
  MONGODB_URI: uri.toString(),
  ATTACHMENT_STORAGE_PROVIDER: undefined,
});
const app = createApp(environment);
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

describe("Phase 8 Knowledge Base integration", { concurrency: false }, () => {
  let workspace: InstanceType<typeof Workspace>;
  let otherWorkspace: InstanceType<typeof Workspace>;
  let admin: Awaited<ReturnType<typeof identity>>;
  let author: Awaited<ReturnType<typeof identity>>;
  let otherAgent: Awaited<ReturnType<typeof identity>>;
  let customer: Awaited<ReturnType<typeof identity>>;
  let outsider: Awaited<ReturnType<typeof identity>>;
  let category: InstanceType<typeof KbCategory>;
  let articleId = "";
  const base = (title = "Reset your password") => ({
    title,
    summary: "Steps for safely resetting a password.",
    content:
      "# Reset password\n\nUse the reset link from the sign-in page.\n\n- Check your inbox\n- Choose a strong password",
    categoryId: category._id,
  });

  before(async () => {
    await mongoose.connect(uri.toString());
    if (mongoose.connection.name !== "supportdesk_test")
      throw new Error("Unsafe test database.");
    await Promise.all([
      Article.deleteMany({}),
      KbCategory.deleteMany({}),
      AuditEvent.deleteMany({}),
      Membership.deleteMany({}),
      Workspace.deleteMany({}),
      Session.deleteMany({}),
      User.deleteMany({}),
    ]);
    const seed = await User.create({
      name: "Seed",
      email: "phase8-seed@example.test",
      passwordHash: await hashPassword(password),
      emailVerifiedAt: new Date(),
    });
    workspace = await Workspace.create({
      name: "Phase 8",
      slug: "phase8",
      createdBy: seed._id,
    });
    otherWorkspace = await Workspace.create({
      name: "Other",
      slug: "phase8-other",
      createdBy: seed._id,
    });
    admin = await identity("phase8-admin@example.test", "admin", workspace._id);
    author = await identity(
      "phase8-author@example.test",
      "agent",
      workspace._id,
    );
    otherAgent = await identity(
      "phase8-agent@example.test",
      "agent",
      workspace._id,
    );
    customer = await identity(
      "phase8-customer@example.test",
      "customer",
      workspace._id,
    );
    outsider = await identity(
      "phase8-outsider@example.test",
      "admin",
      otherWorkspace._id,
    );
  });
  after(async () => {
    if (mongoose.connection.name !== "supportdesk_test")
      throw new Error("Unsafe cleanup database.");
    await Promise.all([
      Article.deleteMany({}),
      KbCategory.deleteMany({}),
      AuditEvent.deleteMany({}),
      Membership.deleteMany({}),
      Workspace.deleteMany({}),
      Session.deleteMany({}),
      User.deleteMany({}),
    ]);
    await mongoose.disconnect();
  });

  it("enforces Admin-only independent category management", async () => {
    assert.equal(
      (
        await author.agent
          .post(`/api/v1/workspaces/${workspace.id}/knowledge-base/categories`)
          .set("X-CSRF-Token", author.csrf)
          .send({ name: "Accounts" })
      ).status,
      403,
    );
    assert.equal(
      (
        await customer.agent
          .post(`/api/v1/workspaces/${workspace.id}/knowledge-base/categories`)
          .set("X-CSRF-Token", customer.csrf)
          .send({ name: "Accounts" })
      ).status,
      403,
    );
    const created = await admin.agent
      .post(`/api/v1/workspaces/${workspace.id}/knowledge-base/categories`)
      .set("X-CSRF-Token", admin.csrf)
      .send({ name: "Accounts", description: "Account help" });
    assert.equal(created.status, 201);
    category = created.body.category;
    assert.equal(
      (
        await admin.agent
          .post(`/api/v1/workspaces/${workspace.id}/knowledge-base/categories`)
          .set("X-CSRF-Token", admin.csrf)
          .send({ name: " accounts " })
      ).status,
      409,
    );
    assert.equal(
      (
        await outsider.agent
          .patch(
            `/api/v1/workspaces/${otherWorkspace.id}/knowledge-base/categories/${category._id}`,
          )
          .set("X-CSRF-Token", outsider.csrf)
          .send({ isActive: false })
      ).status,
      404,
    );
  });

  it("creates unique drafts, restricts Agent editing, and rejects unsafe or inactive content", async () => {
    const created = await author.agent
      .post(`/api/v1/workspaces/${workspace.id}/knowledge-base/articles`)
      .set("X-CSRF-Token", author.csrf)
      .send(base());
    assert.equal(created.status, 201);
    articleId = created.body.article.id;
    const collision = await author.agent
      .post(`/api/v1/workspaces/${workspace.id}/knowledge-base/articles`)
      .set("X-CSRF-Token", author.csrf)
      .send(base());
    assert.equal(collision.status, 201);
    assert.notEqual(collision.body.article.slug, created.body.article.slug);
    assert.equal(
      (
        await otherAgent.agent
          .patch(
            `/api/v1/workspaces/${workspace.id}/knowledge-base/articles/${articleId}`,
          )
          .set("X-CSRF-Token", otherAgent.csrf)
          .send({ summary: "Unauthorized article update attempt." })
      ).status,
      404,
    );
    assert.equal(
      (
        await author.agent
          .patch(
            `/api/v1/workspaces/${workspace.id}/knowledge-base/articles/${articleId}`,
          )
          .set("X-CSRF-Token", author.csrf)
          .send({ content: "<script>alert(1)</script> enough unsafe content" })
      ).status,
      400,
    );
    await admin.agent
      .patch(
        `/api/v1/workspaces/${workspace.id}/knowledge-base/categories/${category._id}`,
      )
      .set("X-CSRF-Token", admin.csrf)
      .send({ isActive: false });
    assert.equal(
      (
        await author.agent
          .post(`/api/v1/workspaces/${workspace.id}/knowledge-base/articles`)
          .set("X-CSRF-Token", author.csrf)
          .send(base("Inactive category article"))
      ).status,
      400,
    );
    await admin.agent
      .patch(
        `/api/v1/workspaces/${workspace.id}/knowledge-base/categories/${category._id}`,
      )
      .set("X-CSRF-Token", admin.csrf)
      .send({ isActive: true });
    assert.ok(await Article.findById(articleId));
  });

  it("enforces Admin publication lifecycle and Customer published-only visibility", async () => {
    assert.equal(
      (
        await customer.agent.get(
          `/api/v1/workspaces/${workspace.id}/knowledge-base/public/articles/reset-your-password`,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await author.agent
          .post(
            `/api/v1/workspaces/${workspace.id}/knowledge-base/articles/${articleId}/publish`,
          )
          .set("X-CSRF-Token", author.csrf)
      ).status,
      403,
    );
    const published = await admin.agent
      .post(
        `/api/v1/workspaces/${workspace.id}/knowledge-base/articles/${articleId}/publish`,
      )
      .set("X-CSRF-Token", admin.csrf);
    assert.equal(published.status, 200);
    const publishedAt = published.body.article.publishedAt;
    const visible = await customer.agent.get(
      `/api/v1/workspaces/${workspace.id}/knowledge-base/public/articles/reset-your-password`,
    );
    assert.equal(visible.status, 200);
    assert.equal("author" in visible.body.article, false);
    assert.equal(
      (
        await outsider.agent.get(
          `/api/v1/workspaces/${otherWorkspace.id}/knowledge-base/public/articles/reset-your-password`,
        )
      ).status,
      404,
    );
    const unpublished = await admin.agent
      .post(
        `/api/v1/workspaces/${workspace.id}/knowledge-base/articles/${articleId}/unpublish`,
      )
      .set("X-CSRF-Token", admin.csrf);
    assert.equal(unpublished.body.article.publishedAt, undefined);
    await admin.agent
      .post(
        `/api/v1/workspaces/${workspace.id}/knowledge-base/articles/${articleId}/publish`,
      )
      .set("X-CSRF-Token", admin.csrf);
    assert.notEqual(
      (await Article.findById(articleId).orFail()).publishedAt?.toISOString(),
      publishedAt,
    );
    await admin.agent
      .post(
        `/api/v1/workspaces/${workspace.id}/knowledge-base/articles/${articleId}/archive`,
      )
      .set("X-CSRF-Token", admin.csrf);
    assert.equal(
      (
        await customer.agent.get(
          `/api/v1/workspaces/${workspace.id}/knowledge-base/public/articles/reset-your-password`,
        )
      ).status,
      404,
    );
    const restored = await admin.agent
      .post(
        `/api/v1/workspaces/${workspace.id}/knowledge-base/articles/${articleId}/restore`,
      )
      .set("X-CSRF-Token", admin.csrf);
    assert.equal(restored.body.article.status, "Draft");
  });

  it("searches only published workspace articles with bounded validation and pagination", async () => {
    await admin.agent
      .post(
        `/api/v1/workspaces/${workspace.id}/knowledge-base/articles/${articleId}/publish`,
      )
      .set("X-CSRF-Token", admin.csrf);
    const title = await customer.agent
      .get(`/api/v1/workspaces/${workspace.id}/knowledge-base/public/search`)
      .query({ search: "password", limit: 1 });
    assert.equal(title.status, 200);
    assert.equal(title.body.articles.length, 1);
    assert.equal(title.body.pagination.page, 1);
    const empty = await customer.agent
      .get(`/api/v1/workspaces/${workspace.id}/knowledge-base/public/search`)
      .query({ search: "nonexistentterm" });
    assert.equal(empty.body.articles.length, 0);
    assert.equal(
      (
        await customer.agent
          .get(
            `/api/v1/workspaces/${workspace.id}/knowledge-base/public/search`,
          )
          .query({ search: "x".repeat(101) })
      ).status,
      400,
    );
    assert.equal(
      (
        await request(app).get(
          `/api/v1/workspaces/${workspace.id}/knowledge-base/public/articles`,
        )
      ).status,
      401,
    );
    assert.ok(
      await AuditEvent.findOne({
        workspaceId: workspace._id,
        action: "KB_ARTICLE_PUBLISHED",
        targetId: articleId,
      }),
    );
  });
});
