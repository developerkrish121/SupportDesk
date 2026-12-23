import dotenv from "dotenv";
import { MongoClient, type Db } from "mongodb";

export const TEST_DATABASE_NAME = "supportdesk_test";
export const EXPECTED_MONGODB_HOST = "cluster1.ekcprk9.mongodb.net";
export const E2E_FRONTEND_ORIGIN = "http://127.0.0.1:4173";
export const E2E_BACKEND_ORIGIN = "http://127.0.0.1:4100";

export type E2EEnvironment = {
  databaseName: typeof TEST_DATABASE_NAME;
  mongoUri: string;
  source: NodeJS.ProcessEnv;
};

export function validateE2EEnvironment(
  values: NodeJS.ProcessEnv,
): E2EEnvironment {
  if (values.NODE_ENV === "production")
    throw new Error("E2E tests cannot run in production mode.");
  if (!values.MONGODB_URI)
    throw new Error("MONGODB_URI is required for E2E tests.");
  if (!values.TEST_DATABASE_NAME)
    throw new Error("TEST_DATABASE_NAME is required for E2E tests.");
  if (values.TEST_DATABASE_NAME !== TEST_DATABASE_NAME)
    throw new Error("E2E tests require the supportdesk_test database.");

  let parsed: URL;
  try {
    parsed = new URL(values.MONGODB_URI);
  } catch {
    throw new Error("MONGODB_URI is invalid.");
  }
  if (!["mongodb:", "mongodb+srv:"].includes(parsed.protocol))
    throw new Error("MONGODB_URI must use a MongoDB protocol.");
  if (parsed.hostname !== EXPECTED_MONGODB_HOST)
    throw new Error("E2E tests refuse the configured MongoDB host.");

  parsed.pathname = `/${TEST_DATABASE_NAME}`;
  return {
    databaseName: TEST_DATABASE_NAME,
    mongoUri: parsed.toString(),
    source: { ...values },
  };
}

export function loadE2EEnvironment(): E2EEnvironment {
  const values: NodeJS.ProcessEnv = {};
  const development = dotenv.config({
    path: "server/.env",
    processEnv: values,
    quiet: true,
  });
  if (development.error)
    throw new Error("The server development environment is unavailable.");
  const test = dotenv.config({
    path: "server/.env.test",
    processEnv: values,
    override: true,
    quiet: true,
  });
  if (test.error)
    throw new Error("The server test environment is unavailable.");
  return validateE2EEnvironment(values);
}

export type VerifiedE2EDatabase = {
  client: MongoClient;
  database: Db;
};

export async function verifyE2EDatabase(
  environment: E2EEnvironment,
): Promise<VerifiedE2EDatabase> {
  const client = new MongoClient(environment.mongoUri, {
    serverSelectionTimeoutMS: 15_000,
  });
  try {
    await client.connect();
    const database = client.db(environment.databaseName);
    if (database.databaseName !== TEST_DATABASE_NAME)
      throw new Error("Connected database identity is unsafe.");
    await database.command({ ping: 1 });
    const hello = await database.admin().command({ hello: 1 });
    if (hello.isWritablePrimary !== true)
      throw new Error("The E2E database primary is not writable.");
    return { client, database };
  } catch {
    await client.close().catch(() => undefined);
    throw new Error("E2E database safety preflight failed.");
  }
}
