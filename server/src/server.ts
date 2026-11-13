import "dotenv/config";
import { createServer } from "node:http";
import { createApp } from "./app.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { parseEnvironment } from "./config/env.js";
import { attachRealtime, closeRealtime } from "./realtime.js";

async function start(): Promise<void> {
  const environment = parseEnvironment(process.env);

  try {
    await connectDatabase(environment.MONGODB_URI);
  } catch (error) {
    throw new Error(
      "Unable to connect to MongoDB. Check MONGODB_URI and Atlas network access.",
      {
        cause: error,
      },
    );
  }

  const server = createServer(createApp(environment));
  attachRealtime(server, environment);
  server.listen(environment.PORT, () => {
    console.log(`SupportDesk API listening at ${environment.API_ORIGIN}`);
  });

  let shuttingDown = false;
  const shutdown = async (signal: NodeJS.Signals) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} received; shutting down.`);
    closeRealtime();
    server.close(async (serverError) => {
      await disconnectDatabase();
      if (serverError) console.error(serverError);
      process.exit(serverError ? 1 : 0);
    });
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
