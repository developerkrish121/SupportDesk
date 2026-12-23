import { createServer, type Server } from "node:http";
import { createApp } from "../../server/src/app.js";
import { parseEnvironment } from "../../server/src/config/env.js";
import { attachRealtime, closeRealtime } from "../../server/src/realtime.js";
import { MemoryAttachmentStorage } from "../../server/src/services/attachment-storage.js";
import { loadE2EEnvironment } from "./environment.js";
import {
  cleanupE2ERun,
  provisionE2ERun,
  type ProvisionedE2ERun,
} from "./lifecycle.js";

export type AdminHarness = ProvisionedE2ERun & {
  server: Server;
  stop(): Promise<void>;
};

export async function startAdminHarness(): Promise<AdminHarness> {
  const environment = loadE2EEnvironment();
  const run = await provisionE2ERun(environment);
  const appEnvironment = parseEnvironment({
    ...environment.source,
    NODE_ENV: "test",
    PORT: "4100",
    MONGODB_URI: environment.mongoUri,
    APP_ORIGIN: "http://127.0.0.1:4173",
    API_ORIGIN: "http://127.0.0.1:4100",
    EMAIL_PROVIDER_API_KEY: undefined,
    EMAIL_FROM: undefined,
    ATTACHMENT_STORAGE_PROVIDER: undefined,
    CLOUDINARY_CLOUD_NAME: undefined,
    CLOUDINARY_API_KEY: undefined,
    CLOUDINARY_API_SECRET: undefined,
  });
  const server = createServer(
    createApp(appEnvironment, new MemoryAttachmentStorage()),
  );
  attachRealtime(server, appEnvironment);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(4100, "127.0.0.1", resolve);
  });
  let stopped = false;
  return {
    ...run,
    server,
    async stop() {
      if (stopped) return;
      stopped = true;
      closeRealtime();
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
      await cleanupE2ERun(run.cleanup, run.baseline);
    },
  };
}
