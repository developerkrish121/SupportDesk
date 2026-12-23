import type { Db } from "mongodb";
import { TEST_DATABASE_NAME } from "./environment";

const EXPECTED_NOTIFICATION_COUNT = 5;
const EXPECTED_TICKET_COUNTER_COUNT = 1;

export type CollectionBaseline = {
  count: number;
  indexes: string[];
};

export type DatabaseBaseline = {
  databaseName: typeof TEST_DATABASE_NAME;
  collections: Record<string, CollectionBaseline>;
  notificationIds: string[];
  ticketCounterIds: string[];
};

export function assertBaselineUnchanged(
  before: DatabaseBaseline,
  after: DatabaseBaseline,
): void {
  if (JSON.stringify(before) !== JSON.stringify(after))
    throw new Error("The E2E database baseline changed.");
}

export async function inspectDatabaseBaseline(
  database: Db,
): Promise<DatabaseBaseline> {
  if (database.databaseName !== TEST_DATABASE_NAME)
    throw new Error(
      "Refusing to inspect a database other than supportdesk_test.",
    );

  const names = (
    await database.listCollections({}, { nameOnly: true }).toArray()
  )
    .map(({ name }) => name)
    .filter((name) => !name.startsWith("system."))
    .sort();
  const collections: Record<string, CollectionBaseline> = {};
  for (const name of names) {
    const collection = database.collection(name);
    collections[name] = {
      count: await collection.countDocuments({}),
      indexes: (await collection.indexes()).map(({ name }) => name).sort(),
    };
  }

  const notificationIds = await exactIds(database, "notifications");
  const ticketCounterIds = await exactIds(database, "ticketcounters");
  if (notificationIds.length !== EXPECTED_NOTIFICATION_COUNT)
    throw new Error("The expected pre-existing notifications are unavailable.");
  if (ticketCounterIds.length !== EXPECTED_TICKET_COUNTER_COUNT)
    throw new Error("The expected pre-existing ticket counter is unavailable.");

  return {
    databaseName: TEST_DATABASE_NAME,
    collections,
    notificationIds,
    ticketCounterIds,
  };
}

async function exactIds(database: Db, collection: string): Promise<string[]> {
  return (
    await database
      .collection(collection)
      .find({}, { projection: { _id: 1 } })
      .sort({ _id: 1 })
      .toArray()
  ).map(({ _id }) => String(_id));
}
