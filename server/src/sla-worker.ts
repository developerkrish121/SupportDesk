import "dotenv/config";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { parseEnvironment } from "./config/env.js";
import { evaluateSlaEvents } from "./services/sla.js";

async function run() {
  const environment = parseEnvironment(process.env);
  await connectDatabase(environment.MONGODB_URI);
  try {
    const result = await evaluateSlaEvents();
    console.log(`SLA evaluation completed for ${result.processed} tickets.`);
  } finally {
    await disconnectDatabase();
  }
}

run().catch((error: unknown) => {
  console.error(
    "SLA evaluation failed.",
    error instanceof Error ? error.message : "Unknown error",
  );
  process.exit(1);
});
