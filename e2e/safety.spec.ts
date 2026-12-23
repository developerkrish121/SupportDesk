import { expect, test } from "@playwright/test";
import { inspectDatabaseBaseline } from "./fixtures/database";
import {
  EXPECTED_MONGODB_HOST,
  loadE2EEnvironment,
  TEST_DATABASE_NAME,
  validateE2EEnvironment,
  verifyE2EDatabase,
} from "./fixtures/environment";

function validValues(): NodeJS.ProcessEnv {
  return {
    NODE_ENV: "test",
    TEST_DATABASE_NAME,
    MONGODB_URI: `mongodb+srv://placeholder@${EXPECTED_MONGODB_HOST}/development`,
  };
}

test("rejects production mode", () => {
  expect(() =>
    validateE2EEnvironment({ ...validValues(), NODE_ENV: "production" }),
  ).toThrow("cannot run in production mode");
});

test("rejects the wrong database name", () => {
  expect(() =>
    validateE2EEnvironment({
      ...validValues(),
      TEST_DATABASE_NAME: "supportdesk-development",
    }),
  ).toThrow("require the supportdesk_test database");
});

test("rejects an unexpected database host", () => {
  expect(() =>
    validateE2EEnvironment({
      ...validValues(),
      MONGODB_URI: "mongodb+srv://placeholder@example.invalid/development",
    }),
  ).toThrow("refuse the configured MongoDB host");
});

test("fails safely when required configuration is missing", () => {
  expect(() => validateE2EEnvironment({ NODE_ENV: "test" })).toThrow(
    "MONGODB_URI is required",
  );
});

test("passes the verified test-environment preflight", async () => {
  const verified = await verifyE2EDatabase(loadE2EEnvironment());
  try {
    expect(verified.database.databaseName).toBe(TEST_DATABASE_NAME);
  } finally {
    await verified.client.close();
  }
});

test("baseline inspection is read-only", async () => {
  const verified = await verifyE2EDatabase(loadE2EEnvironment());
  try {
    const before = await inspectDatabaseBaseline(verified.database);
    const after = await inspectDatabaseBaseline(verified.database);
    expect(after).toEqual(before);
    expect(before.notificationIds).toHaveLength(5);
    expect(before.ticketCounterIds).toHaveLength(1);
  } finally {
    await verified.client.close();
  }
});
