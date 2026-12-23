import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { describe, it } from "node:test";
import { type Db, type MongoClient, ObjectId } from "mongodb";
import { TestRunCleanup } from "./test-run-cleanup.js";

function fakeDatabase(options?: { failCollection?: string }) {
  const deletions: Array<{ collection: string; filter: unknown }> = [];
  const database = {
    databaseName: "supportdesk_test",
    collection(collection: string) {
      return {
        async deleteMany(filter: unknown) {
          if (collection === options?.failCollection)
            throw new Error("simulated cleanup failure");
          deletions.push({ collection, filter });
          return { acknowledged: true, deletedCount: 1 };
        },
      };
    },
  } as unknown as Db;
  return { database, deletions };
}

function commandClient(): MongoClient {
  return new EventEmitter() as unknown as MongoClient;
}

describe("test-run cleanup safety", () => {
  it("deletes only explicitly tracked document IDs", async () => {
    const cleanup = new TestRunCleanup("supportdesk_test");
    const userId = new ObjectId();
    const sessionId = new ObjectId();
    cleanup.track("users", userId);
    cleanup.track("users", userId);
    cleanup.track("sessions", sessionId);
    const { database, deletions } = fakeDatabase();

    await cleanup.cleanup(database);

    assert.deepEqual(deletions, [
      { collection: "users", filter: { _id: { $in: [userId] } } },
      {
        collection: "sessions",
        filter: { _id: { $in: [sessionId] } },
      },
    ]);
  });

  it("does not include a pre-existing document in cleanup targets", async () => {
    const cleanup = new TestRunCleanup("supportdesk_test");
    const testUserId = new ObjectId();
    const preExistingUserId = new ObjectId();
    cleanup.track("users", testUserId);
    const { database, deletions } = fakeDatabase();

    await cleanup.cleanup(database);

    assert.deepEqual(deletions[0], {
      collection: "users",
      filter: { _id: { $in: [testUserId] } },
    });
    assert.notEqual(String(testUserId), String(preExistingUserId));
  });

  it("exposes only exact tracked IDs for non-secret run manifests", () => {
    const cleanup = new TestRunCleanup("supportdesk_test");
    const first = new ObjectId();
    const second = new ObjectId();
    cleanup.track("users", second);
    cleanup.track("users", first);

    assert.deepEqual(cleanup.trackedDocuments(), {
      users: [String(first), String(second)].sort(),
    });
  });

  it("refuses every database other than supportdesk_test", async () => {
    assert.throws(
      () => new TestRunCleanup("supportdesk-development"),
      /only for supportdesk_test/,
    );
    const cleanup = new TestRunCleanup("supportdesk_test");
    cleanup.track("users", new ObjectId());
    const { database } = fakeDatabase();
    Object.defineProperty(database, "databaseName", {
      value: "supportdesk-development",
    });
    await assert.rejects(cleanup.cleanup(database), /outside supportdesk_test/);
  });

  it("retains unprocessed IDs after a partial cleanup failure", async () => {
    const cleanup = new TestRunCleanup("supportdesk_test");
    cleanup.track("users", new ObjectId());
    cleanup.track("sessions", new ObjectId());
    const failed = fakeDatabase({ failCollection: "users" });
    await assert.rejects(cleanup.cleanup(failed.database), /simulated/);

    const retried = fakeDatabase();
    await cleanup.cleanup(retried.database);
    assert.equal(retried.deletions.length, 2);
  });

  it("guards every deletion and retains later IDs after an identity mismatch", async () => {
    const cleanup = new TestRunCleanup("supportdesk_test");
    const userId = new ObjectId();
    const sessionId = new ObjectId();
    cleanup.track("users", userId);
    cleanup.track("sessions", sessionId);

    let identityChecks = 0;
    const deletions: Array<{ collection: string; filter: unknown }> = [];
    const changingDatabase = {
      get databaseName() {
        identityChecks += 1;
        return identityChecks < 3
          ? "supportdesk_test"
          : "supportdesk-development";
      },
      collection(collection: string) {
        return {
          async deleteMany(filter: unknown) {
            deletions.push({ collection, filter });
            return { acknowledged: true, deletedCount: 1 };
          },
        };
      },
    } as unknown as Db;

    await assert.rejects(
      cleanup.cleanup(changingDatabase),
      /outside supportdesk_test/,
    );
    assert.equal(identityChecks, 3);
    assert.deepEqual(deletions, [
      { collection: "users", filter: { _id: { $in: [userId] } } },
    ]);

    const retried = fakeDatabase();
    await cleanup.cleanup(retried.database);
    assert.deepEqual(retried.deletions, [
      {
        collection: "sessions",
        filter: { _id: { $in: [sessionId] } },
      },
    ]);
  });

  it("cleans documents recorded before a test fails halfway through", async () => {
    const cleanup = new TestRunCleanup("supportdesk_test");
    const partiallyCreatedUser = new ObjectId();
    cleanup.track("users", partiallyCreatedUser);
    const { database, deletions } = fakeDatabase();

    await cleanup.cleanup(database);

    assert.deepEqual(deletions, [
      {
        collection: "users",
        filter: { _id: { $in: [partiallyCreatedUser] } },
      },
    ]);
  });

  it("allows repeated cleanup without issuing broad deletions", async () => {
    const cleanup = new TestRunCleanup("supportdesk_test");
    cleanup.track("users", new ObjectId());
    const { database, deletions } = fakeDatabase();
    await cleanup.cleanup(database);
    await cleanup.cleanup(database);
    assert.equal(deletions.length, 1);
  });

  it("tracks a confirmed findAndModify upsert by its returned ID", async () => {
    const cleanup = new TestRunCleanup("supportdesk_test");
    const client = commandClient();
    const upsertedId = new ObjectId();
    const unrelatedId = new ObjectId();
    cleanup.attach(client);
    client.emit("commandStarted", {
      commandName: "findAndModify",
      databaseName: "supportdesk_test",
      requestId: 101,
      command: { findAndModify: "ticketcounters", upsert: true },
    });
    client.emit("commandSucceeded", {
      commandName: "findAndModify",
      requestId: 101,
      reply: {
        lastErrorObject: { updatedExisting: false, upserted: upsertedId },
      },
    });
    const { database, deletions } = fakeDatabase();

    await cleanup.cleanup(database);
    cleanup.detach();

    assert.deepEqual(deletions, [
      {
        collection: "ticketcounters",
        filter: { _id: { $in: [upsertedId] } },
      },
    ]);
    assert.notEqual(String(upsertedId), String(unrelatedId));
  });

  it("tracks insert IDs only after the write succeeds", async () => {
    const cleanup = new TestRunCleanup("supportdesk_test");
    const client = commandClient();
    const insertedId = new ObjectId();
    const failedId = new ObjectId();
    cleanup.attach(client);
    client.emit("commandStarted", {
      commandName: "insert",
      databaseName: "supportdesk_test",
      requestId: 105,
      command: { insert: "users", documents: [{ _id: insertedId }] },
    });
    client.emit("commandSucceeded", {
      commandName: "insert",
      requestId: 105,
      reply: {},
    });
    client.emit("commandStarted", {
      commandName: "insert",
      databaseName: "supportdesk_test",
      requestId: 106,
      command: { insert: "users", documents: [{ _id: failedId }] },
    });
    client.emit("commandFailed", { commandName: "insert", requestId: 106 });
    const { database, deletions } = fakeDatabase();

    await cleanup.cleanup(database);
    cleanup.detach();

    assert.deepEqual(deletions, [
      {
        collection: "users",
        filter: { _id: { $in: [insertedId] } },
      },
    ]);
  });

  it("does not track an ordinary findAndModify update", async () => {
    const cleanup = new TestRunCleanup("supportdesk_test");
    const client = commandClient();
    cleanup.attach(client);
    client.emit("commandStarted", {
      commandName: "findAndModify",
      databaseName: "supportdesk_test",
      requestId: 102,
      command: { findAndModify: "ticketcounters", upsert: true },
    });
    client.emit("commandSucceeded", {
      commandName: "findAndModify",
      requestId: 102,
      reply: { lastErrorObject: { updatedExisting: true } },
    });
    const { database, deletions } = fakeDatabase();

    await cleanup.cleanup(database);
    cleanup.detach();

    assert.deepEqual(deletions, []);
  });

  it("does not track a failed findAndModify command", async () => {
    const cleanup = new TestRunCleanup("supportdesk_test");
    const client = commandClient();
    cleanup.attach(client);
    client.emit("commandStarted", {
      commandName: "findAndModify",
      databaseName: "supportdesk_test",
      requestId: 103,
      command: { findAndModify: "ticketcounters", upsert: true },
    });
    client.emit("commandFailed", {
      commandName: "findAndModify",
      requestId: 103,
    });
    client.emit("commandSucceeded", {
      commandName: "findAndModify",
      requestId: 103,
      reply: {
        lastErrorObject: {
          updatedExisting: false,
          upserted: new ObjectId(),
        },
      },
    });
    const { database, deletions } = fakeDatabase();

    await cleanup.cleanup(database);
    cleanup.detach();

    assert.deepEqual(deletions, []);
  });

  it("retries and idempotently cleans a tracked findAndModify upsert", async () => {
    const cleanup = new TestRunCleanup("supportdesk_test");
    const client = commandClient();
    const upsertedId = new ObjectId();
    cleanup.attach(client);
    client.emit("commandStarted", {
      commandName: "findAndModify",
      databaseName: "supportdesk_test",
      requestId: 104,
      command: { findAndModify: "ticketcounters", upsert: true },
    });
    client.emit("commandSucceeded", {
      commandName: "findAndModify",
      requestId: 104,
      reply: {
        lastErrorObject: { updatedExisting: false, upserted: upsertedId },
      },
    });

    const failed = fakeDatabase({ failCollection: "ticketcounters" });
    await assert.rejects(cleanup.cleanup(failed.database), /simulated/);
    const retried = fakeDatabase();
    await cleanup.cleanup(retried.database);
    await cleanup.cleanup(retried.database);
    cleanup.detach();

    assert.deepEqual(retried.deletions, [
      {
        collection: "ticketcounters",
        filter: { _id: { $in: [upsertedId] } },
      },
    ]);
  });
});
