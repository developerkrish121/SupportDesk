import { createServer } from "node:http";
import { createApp } from "../../server/src/app.js";
import {
  connectDatabase,
  disconnectDatabase,
} from "../../server/src/config/database.js";
import { parseEnvironment } from "../../server/src/config/env.js";
import { attachRealtime, closeRealtime } from "../../server/src/realtime.js";
import {
  E2E_BACKEND_ORIGIN,
  E2E_FRONTEND_ORIGIN,
  loadE2EEnvironment,
  verifyE2EDatabase,
} from "./environment";

const configuration = loadE2EEnvironment();
const preflight = await verifyE2EDatabase(configuration);
await preflight.client.close();

const environment = parseEnvironment({
  ...configuration.source,
  NODE_ENV: "test",
  MONGODB_URI: configuration.mongoUri,
  APP_ORIGIN: E2E_FRONTEND_ORIGIN,
  API_ORIGIN: E2E_BACKEND_ORIGIN,
  PORT: "4100",
});
await connectDatabase(environment.MONGODB_URI);

const server = createServer(createApp(environment));
attachRealtime(server, environment);
server.listen(environment.PORT, "127.0.0.1", () => {
  console.log("SupportDesk E2E API is ready on 127.0.0.1.");
});

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  closeRealtime();
  server.close(async () => {
    await disconnectDatabase();
    process.exit(0);
  });
}

process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());
