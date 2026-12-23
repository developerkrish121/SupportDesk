import type { Db, MongoClient, ObjectId } from "mongodb";

type DocumentId = ObjectId;

type StartedCommand = {
  commandName: string;
  databaseName: string;
  requestId: number;
  command: {
    insert?: string;
    documents?: Array<{ _id?: DocumentId }>;
    update?: string;
    updates?: Array<{ upsert?: boolean }>;
    findAndModify?: string;
    upsert?: boolean;
  };
};

type SucceededCommand = {
  commandName: string;
  requestId: number;
  reply: {
    writeErrors?: Array<{ index: number }>;
    upserted?: Array<{ index: number; _id: DocumentId }>;
    lastErrorObject?: {
      updatedExisting?: boolean;
      upserted?: DocumentId;
    };
  };
};

type FailedCommand = { requestId: number };

type PendingWrite =
  | { commandName: "insert"; collection: string; ids: DocumentId[] }
  | { commandName: "update"; collection: string; indexes: Set<number> }
  | { commandName: "findAndModify"; collection: string };

export class TestRunCleanup {
  readonly #databaseName: string;
  readonly #ids = new Map<string, Map<string, DocumentId>>();
  readonly #pendingWrites = new Map<number, PendingWrite>();
  #client?: MongoClient;

  constructor(databaseName: string) {
    if (databaseName !== "supportdesk_test")
      throw new Error("Test cleanup is allowed only for supportdesk_test.");
    this.#databaseName = databaseName;
  }

  attach(client: MongoClient): void {
    if (this.#client)
      throw new Error("Test cleanup tracker is already attached.");
    this.#client = client;
    client.on("commandStarted", this.#onCommandStarted);
    client.on("commandSucceeded", this.#onCommandSucceeded);
    client.on("commandFailed", this.#onCommandFailed);
  }

  detach(): void {
    this.#client?.off("commandStarted", this.#onCommandStarted);
    this.#client?.off("commandSucceeded", this.#onCommandSucceeded);
    this.#client?.off("commandFailed", this.#onCommandFailed);
    this.#client = undefined;
    this.#pendingWrites.clear();
  }

  track(collection: string, id: DocumentId): void {
    const ids = this.#ids.get(collection) ?? new Map<string, DocumentId>();
    ids.set(String(id), id);
    this.#ids.set(collection, ids);
  }

  trackedDocuments(): Record<string, string[]> {
    return Object.fromEntries(
      [...this.#ids.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([collection, ids]) => [collection, [...ids.keys()].sort()]),
    );
  }

  async cleanup(database: Db): Promise<void> {
    this.#assertTestDatabase(database);

    for (const [collection, tracked] of this.#ids) {
      const ids = [...tracked.values()];
      if (ids.length === 0) continue;
      this.#assertTestDatabase(database);
      await database.collection(collection).deleteMany({ _id: { $in: ids } });
      this.#ids.delete(collection);
    }
  }

  #assertTestDatabase(database: Db): void {
    if (
      this.#databaseName !== "supportdesk_test" ||
      database.databaseName !== "supportdesk_test"
    )
      throw new Error("Refusing cleanup outside supportdesk_test.");
  }

  readonly #onCommandStarted = (event: StartedCommand): void => {
    if (event.databaseName !== this.#databaseName) return;
    if (event.commandName === "insert" && event.command.insert) {
      const ids = (event.command.documents ?? []).flatMap((document) =>
        document._id === undefined ? [] : [document._id],
      );
      if (ids.length > 0)
        this.#pendingWrites.set(event.requestId, {
          commandName: "insert",
          collection: event.command.insert,
          ids,
        });
      return;
    }
    if (event.commandName === "update" && event.command.update) {
      const indexes = new Set<number>();
      event.command.updates?.forEach((update, index) => {
        if (update.upsert) indexes.add(index);
      });
      if (indexes.size > 0)
        this.#pendingWrites.set(event.requestId, {
          commandName: "update",
          collection: event.command.update,
          indexes,
        });
      return;
    }
    if (
      event.commandName === "findAndModify" &&
      event.command.findAndModify &&
      event.command.upsert === true
    )
      this.#pendingWrites.set(event.requestId, {
        commandName: "findAndModify",
        collection: event.command.findAndModify,
      });
  };

  readonly #onCommandSucceeded = (event: SucceededCommand): void => {
    const pending = this.#pendingWrites.get(event.requestId);
    if (!pending) return;
    this.#pendingWrites.delete(event.requestId);
    if (pending.commandName !== event.commandName) return;
    if (pending.commandName === "insert") {
      const failed = new Set(
        (event.reply.writeErrors ?? []).map(({ index }) => index),
      );
      pending.ids.forEach((id, index) => {
        if (!failed.has(index)) this.track(pending.collection, id);
      });
      return;
    }
    if (pending.commandName === "update") {
      for (const upsert of event.reply.upserted ?? [])
        if (pending.indexes.has(upsert.index))
          this.track(pending.collection, upsert._id);
      return;
    }
    const result = event.reply.lastErrorObject;
    if (result?.updatedExisting === false && result.upserted)
      this.track(pending.collection, result.upserted);
  };

  readonly #onCommandFailed = (event: FailedCommand): void => {
    this.#pendingWrites.delete(event.requestId);
  };
}
