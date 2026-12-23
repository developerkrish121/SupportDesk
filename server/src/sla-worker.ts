import "dotenv/config";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { parseEnvironment } from "./config/env.js";
import { evaluateSlaEvents, safeSlaErrorName } from "./services/sla.js";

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
    JSON.stringify({
      level: "error",
      event: "sla_evaluation_failed",
      errorName: safeSlaErrorName(error),
    }),
  );
  process.exit(1);
});
