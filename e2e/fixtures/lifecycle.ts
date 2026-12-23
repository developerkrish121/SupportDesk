import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import mongoose from "mongoose";
import request, { type SuperAgentTest } from "supertest";
import { createApp } from "../../server/src/app.js";
import { parseEnvironment } from "../../server/src/config/env.js";
import { TestRunCleanup } from "../../server/src/integration/test-run-cleanup.js";
import {
  assertBaselineUnchanged,
  inspectDatabaseBaseline,
  type DatabaseBaseline,
} from "./database.js";
import {
  TEST_DATABASE_NAME,
  type E2EEnvironment,
  verifyE2EDatabase,
} from "./environment.js";
import { writeRunManifest, type E2ERunManifest } from "./manifest.js";

const E2E_PASSWORD = "E2eStrongPassword123";

type AuthenticatedClient = {
  agent: SuperAgentTest;
  csrf: string;
  userId: string;
};

export type ProvisionedE2ERun = {
  manifest: E2ERunManifest;
  baseline: DatabaseBaseline;
  cleanup: TestRunCleanup;
  credentials: {
    admin: { email: string; password: string };
    agent: { email: string; password: string };
    customer: { email: string; password: string };
  };
};

export async function provisionE2ERun(
  environment: E2EEnvironment,
): Promise<ProvisionedE2ERun> {
  const verified = await verifyE2EDatabase(environment);
  const baseline = await inspectDatabaseBaseline(verified.database);
  await verified.client.close();

  const cleanup = new TestRunCleanup(TEST_DATABASE_NAME);
  await mongoose.connect(environment.mongoUri, { monitorCommands: true });
  if (mongoose.connection.name !== TEST_DATABASE_NAME) {
    await mongoose.disconnect();
    throw new Error("Fixture provisioning connected to an unsafe database.");
  }
  cleanup.attach(mongoose.connection.getClient());

  const app = createApp(
    parseEnvironment({
      ...environment.source,
      NODE_ENV: "test",
      MONGODB_URI: environment.mongoUri,
      EMAIL_PROVIDER_API_KEY: undefined,
      EMAIL_FROM: undefined,
      ATTACHMENT_STORAGE_PROVIDER: undefined,
      CLOUDINARY_CLOUD_NAME: undefined,
      CLOUDINARY_API_KEY: undefined,
      CLOUDINARY_API_SECRET: undefined,
    }),
  );
  const runId = randomUUID();
  const shortRunId = runId.replaceAll("-", "").slice(0, 16);
  const email = (role: string) => `${role}.${shortRunId}@example.test`;
  const slug = (name: string) => `${name}-${shortRunId}`;

  try {
    const adminEmail = email("admin");
    const adminRegistration = await request(app)
      .post("/api/v1/auth/admin/register")
      .send({ name: "E2E Admin", email: adminEmail, password: E2E_PASSWORD });
    expectStatus(adminRegistration.status, 201, "Admin registration");
    await verifyPreview(app, adminRegistration.body.developmentPreview);
    const admin = await login(app, adminEmail);

    const primary = await createWorkspace(
      admin,
      slug("e2e-primary"),
      "E2E Primary Workspace",
    );
    const isolation = await createWorkspace(
      admin,
      slug("e2e-isolation"),
      "E2E Isolation Workspace",
    );

    const agentEmail = email("agent");
    const invitation = await admin.agent
      .post(`/api/v1/workspaces/${primary}/invitations`)
      .set("X-CSRF-Token", admin.csrf)
      .send({ email: agentEmail });
    expectStatus(invitation.status, 201, "Agent invitation");
    const invitationToken = previewToken(invitation.body.developmentPreview);
    const accepted = await request(app)
      .post("/api/v1/invitations/accept")
      .send({
        token: invitationToken,
        name: "E2E Agent",
        password: E2E_PASSWORD,
      });
    expectStatus(accepted.status, 200, "Agent invitation acceptance");
    const agent = await login(app, agentEmail);

    const customerEmail = email("customer");
    const customerRegistration = await request(app)
      .post("/api/v1/auth/customer/register")
      .send({
        workspaceSlug: slug("e2e-primary"),
        name: "E2E Customer",
        email: customerEmail,
        password: E2E_PASSWORD,
      });
    expectStatus(customerRegistration.status, 201, "Customer registration");
    await verifyPreview(app, customerRegistration.body.developmentPreview);
    const customer = await login(app, customerEmail);

    await assertTenantDenied(agent, isolation);
    await assertTenantDenied(customer, isolation);

    const relationships: E2ERunManifest["relationships"] = {
      primaryWorkspaceId: primary,
      isolationWorkspaceId: isolation,
      adminUserId: admin.userId,
      agentUserId: agent.userId,
      customerUserId: customer.userId,
    };
    const manifest: E2ERunManifest = {
      runId,
      databaseName: TEST_DATABASE_NAME,
      createdAt: new Date().toISOString(),
      resources: cleanup.trackedDocuments(),
      relationships,
    };
    await writeRunManifest(
      manifest,
      resolve("e2e", ".tmp", `run-${runId}.json`),
    );
    return {
      manifest,
      baseline,
      cleanup,
      credentials: {
        admin: { email: adminEmail, password: E2E_PASSWORD },
        agent: { email: agentEmail, password: E2E_PASSWORD },
        customer: { email: customerEmail, password: E2E_PASSWORD },
      },
    };
  } catch (error) {
    try {
      await cleanupE2ERun(cleanup, baseline);
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        "Fixture provisioning and cleanup both failed.",
      );
    }
    throw error;
  }
}

export async function cleanupE2ERun(
  cleanup: TestRunCleanup,
  baseline: DatabaseBaseline,
): Promise<DatabaseBaseline> {
  const database = mongoose.connection.db;
  if (!database || mongoose.connection.name !== TEST_DATABASE_NAME)
    throw new Error("E2E cleanup database identity is unsafe.");
  try {
    await cleanup.cleanup(database);
    const finalBaseline = await inspectDatabaseBaseline(database);
    assertBaselineUnchanged(baseline, finalBaseline);
    return finalBaseline;
  } finally {
    cleanup.detach();
    await mongoose.disconnect();
  }
}

async function verifyPreview(
  app: ReturnType<typeof createApp>,
  preview: unknown,
) {
  const token = previewToken(preview);
  const response = await request(app)
    .post("/api/v1/auth/email/verify")
    .send({ token });
  expectStatus(response.status, 200, "Email verification");
}

function previewToken(preview: unknown): string {
  if (typeof preview !== "string")
    throw new Error("Development preview is unavailable.");
  const token = new URL(preview).searchParams.get("token");
  if (!token) throw new Error("Development preview is invalid.");
  return token;
}

async function login(
  app: ReturnType<typeof createApp>,
  email: string,
): Promise<AuthenticatedClient> {
  const agent = request.agent(app);
  const response = await agent
    .post("/api/v1/auth/login")
    .send({ email, password: E2E_PASSWORD });
  expectStatus(response.status, 200, "Login");
  if (typeof response.body.csrfToken !== "string")
    throw new Error("Login did not return CSRF state.");
  if (typeof response.body.user?.id !== "string")
    throw new Error("Login did not return a user ID.");
  return {
    agent,
    csrf: response.body.csrfToken,
    userId: response.body.user.id,
  };
}

async function createWorkspace(
  client: AuthenticatedClient,
  slug: string,
  name: string,
): Promise<string> {
  const response = await client.agent
    .post("/api/v1/workspaces")
    .set("X-CSRF-Token", client.csrf)
    .send({ name, slug });
  expectStatus(response.status, 201, "Workspace creation");
  return String(response.body.workspace.id);
}

async function assertTenantDenied(
  client: AuthenticatedClient,
  workspaceId: string,
): Promise<void> {
  const response = await client.agent.get(
    `/api/v1/workspaces/${workspaceId}/administration`,
  );
  expectStatus(response.status, 403, "Tenant isolation check");
}

function expectStatus(
  actual: number,
  expected: number,
  operation: string,
): void {
  if (actual !== expected)
    throw new Error(`${operation} failed with HTTP ${actual}.`);
}
