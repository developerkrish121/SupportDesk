import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  startAdminHarness,
  type AdminHarness,
} from "./fixtures/admin-harness.js";

let harness: AdminHarness;
const workspace = () => harness.manifest.relationships.primaryWorkspaceId;
const unique = (name: string) =>
  `${name} ${harness.manifest.runId.slice(0, 8)}`;

test.describe.configure({ mode: "serial" });
test.beforeAll(async () => {
  harness = await startAdminHarness();
});
test.afterAll(async () => {
  await harness?.stop();
});

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(harness.credentials.admin.email);
  await page
    .getByRole("textbox", { name: "Password", exact: true })
    .fill(harness.credentials.admin.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await page.goto(`/workspaces/${workspace()}/dashboard`);
  await expect(
    page
      .locator("header")
      .getByText(`Workspace ${workspace().slice(-6)}`, { exact: true }),
  ).toBeVisible();
}

test("Admin signs in, reviews dashboard filters, and accesses workspace", async ({
  page,
}) => {
  await login(page);
  await expect(
    page.getByRole("heading", { name: "Support dashboard" }),
  ).toBeVisible();
  await expect(page.getByText("Tickets created")).toBeVisible();
  await page.getByLabel("Date range").selectOption("7d");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText("Tickets created")).toBeVisible();
});

test("Admin manages categories, tickets, assignment, status, conversation, and attachment", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await login(page);
  await page.goto(`/workspaces/${workspace()}#ticket-categories`);
  const category = unique("Browser category");
  await page.getByPlaceholder("e.g. Billing").fill(category);
  await page.getByRole("button", { name: "Add category" }).click();
  await expect(page.getByText(category)).toBeVisible();

  await page.goto(`/workspaces/${workspace()}#tickets`);
  await page.getByRole("button", { name: "Create ticket" }).first().click();
  const create = page
    .getByRole("heading", { name: "Create ticket" })
    .locator("..")
    .locator("..");
  await create.getByRole("button", { name: "Create ticket" }).click();
  await create
    .getByPlaceholder("Brief summary of the issue")
    .fill(unique("Browser ticket"));
  await create
    .getByPlaceholder("Describe what happened and what you need help with")
    .fill(
      "A safe automated browser ticket used for Admin workflow verification.",
    );
  await create.getByLabel("Category").selectOption({ label: category });
  await create.getByLabel("Customer").selectOption({ index: 1 });
  await create.getByRole("button", { name: "Create ticket" }).click();
  await expect(page.getByText("Ticket created successfully.")).toBeVisible();

  const subject = unique("Browser ticket");
  await page.getByLabel("Search tickets").fill(subject);
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText(subject)).toBeVisible();
  await page.getByRole("link", { name: new RegExp(subject) }).click();
  await expect(
    page.getByText(harness.credentials.customer.email),
  ).toBeVisible();

  await page.getByLabel("Assignee").selectOption({ label: "E2E Agent" });
  await page.getByRole("button", { name: "Save assignment" }).click();
  await expect(
    page.getByText("Assignment updated successfully."),
  ).toBeVisible();
  await page.getByLabel("Priority").selectOption("High");
  await page.getByRole("button", { name: "Update priority" }).click();
  await expect(page.getByText("Priority updated successfully.")).toBeVisible();
  await page.getByLabel("Status").selectOption("In Progress");
  await page.getByRole("button", { name: "Update status" }).click();
  await expect(page.getByText("Status updated successfully.")).toBeVisible();

  await page.getByPlaceholder("Write your reply").fill("Public browser reply");
  await page.getByRole("button", { name: "Send reply" }).click();
  await expect(page.getByText("Reply sent.")).toBeVisible();
  await page.getByLabel("Message visibility").selectOption("INTERNAL_NOTE");
  await page
    .getByPlaceholder("Share context with your support team")
    .fill("Private browser note");
  const file = resolve("e2e", ".tmp", "admin-safe-note.txt");
  await page.getByLabel("Add attachments").setInputFiles({
    name: "admin-safe-note.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("SupportDesk safe E2E attachment"),
  });
  await page.getByRole("button", { name: "Add internal note" }).click();
  await expect(page.getByText("Internal note added.")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "admin-safe-note.txt" }),
  ).toBeVisible();
  void file;

  await page.getByLabel("Assignee").selectOption("");
  await page.getByRole("button", { name: "Save assignment" }).click();
  await expect(
    page.getByText("Assignment updated successfully."),
  ).toBeVisible();
});

test("Admin manages Team, SLA, Knowledge Base, feedback, notifications, and logout", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await login(page);
  await page.goto(`/workspaces/${workspace()}#team`);
  await expect(
    page.getByRole("heading", { name: "Team & workspace" }),
  ).toBeVisible();
  await expect(page.getByText(harness.credentials.agent.email)).toBeVisible();
  await page
    .getByPlaceholder("agent@example.com")
    .fill(unique("pending").replaceAll(" ", ".") + "@example.test");
  await page.getByRole("button", { name: "Send invitation" }).click();
  await expect(
    page.getByText("Invitation created. Email delivery is not configured."),
  ).toBeVisible();

  await page.goto(`/workspaces/${workspace()}#sla-policies`);
  await page.getByLabel("Policy name").fill(unique("Browser SLA"));
  for (const label of ["First response (minutes)", "Resolution (minutes)"])
    for (const input of await page.getByLabel(label).all())
      await input.fill(label.startsWith("First") ? "60" : "240");
  await page.getByRole("button", { name: "Create policy" }).click();
  await expect(page.getByText("SLA policy created.")).toBeVisible();

  await page.goto(`/workspaces/${workspace()}#knowledge-base`);
  const kbCategory = unique("Browser KB");
  await page.getByPlaceholder("Category name").fill(kbCategory);
  await page
    .getByPlaceholder("Short description")
    .fill("Browser managed knowledge category");
  await page.getByRole("button", { name: "Add category" }).click();
  await expect(page.getByText(kbCategory)).toBeVisible();
  await page.getByRole("button", { name: "New article" }).click();
  await page.getByLabel("Title").fill(unique("Browser article"));
  await page
    .getByLabel("Short description")
    .fill("A browser-created Knowledge Base article summary.");
  await page.getByLabel("Category").selectOption({ label: kbCategory });
  await page
    .getByLabel("Article content")
    .fill(
      "## Browser verification\n\nThis article was created through the real Admin interface.",
    );
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Article saved successfully.")).toBeVisible();
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText("Article updated successfully.")).toBeVisible();

  await page.goto(`/workspaces/${workspace()}#customer-feedback`);
  await expect(
    page.getByRole("heading", { name: "Customer feedback" }),
  ).toBeVisible();
  await expect(page.getByText("Total responses")).toBeVisible();
  await page.goto(`/workspaces/${workspace()}#notifications`);
  await expect(
    page.getByRole("heading", { name: "Notifications" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /user menu/i }).click();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto(`/workspaces/${workspace()}`);
  await expect(page).toHaveURL(/\/login$/);
});
