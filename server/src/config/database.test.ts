import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import mongoose from "mongoose";
import { connectDatabase, disconnectDatabase } from "./database.js";

describe("database connection configuration", () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it("reuses an in-flight connection instead of opening duplicates", async () => {
    const pending = new Promise<typeof mongoose>(() => undefined);
    const connect = mock.method(mongoose, "connect", () => pending);

    const first = connectDatabase("mongodb://localhost:27017/supportdesk-test");
    const second = connectDatabase(
      "mongodb://localhost:27017/supportdesk-test",
    );

    assert.equal(first, second);
    assert.equal(connect.mock.callCount(), 1);
  });

  it("does not disconnect an already disconnected client", async () => {
    const disconnect = mock.method(mongoose, "disconnect");

    await disconnectDatabase();

    assert.equal(disconnect.mock.callCount(), 0);
  });
});
