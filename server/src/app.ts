import cors from "cors";
import express from "express";
import helmet from "helmet";
import type { Environment } from "./config/env.js";
import { isDatabaseReady } from "./config/database.js";
import { errorHandler, notFoundHandler } from "./middleware/errors.js";
import { requestContext } from "./middleware/request-context.js";
import { authRouter } from "./routes/auth.js";
import { categoryRouter } from "./routes/categories.js";
import { dashboardRouter } from "./routes/dashboard.js";
import { invitationRouter } from "./routes/invitations.js";
import { feedbackRouter, ticketFeedbackRouter } from "./routes/feedback.js";
import { knowledgeBaseRouter } from "./routes/knowledge-base.js";
import { messageRouter } from "./routes/messages.js";
import { notificationRouter } from "./routes/notifications.js";
import { slaPolicyRouter } from "./routes/sla-policies.js";
import { ticketRouter } from "./routes/tickets.js";
import { workspaceRouter } from "./routes/workspaces.js";
import {
  createAttachmentStorage,
  type AttachmentStorage,
} from "./services/attachment-storage.js";

export function createApp(
  environment: Environment,
  attachmentStorage?: AttachmentStorage,
) {
  const app = express();

  app.disable("x-powered-by");
  if (environment.TRUST_PROXY_HOPS > 0)
    app.set("trust proxy", environment.TRUST_PROXY_HOPS);
  app.use(requestContext);
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) =>
        callback(null, !origin || origin === environment.APP_ORIGIN),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: "100kb" }));

  app.get("/api/v1/health", (_request, response) => {
    response.status(200).json({ status: "ok" });
  });

  app.get("/api/v1/readiness", (_request, response) => {
    const ready = isDatabaseReady();
    response.status(ready ? 200 : 503).json({
      status: ready ? "ready" : "not_ready",
      checks: { database: ready ? "connected" : "disconnected" },
    });
  });

  app.use("/api/v1/auth", authRouter(environment));
  app.use(
    "/api/v1/workspaces/:workspaceId/tickets/:ticketId/feedback",
    ticketFeedbackRouter(environment),
  );
  app.use(
    "/api/v1/workspaces/:workspaceId/feedback",
    feedbackRouter(environment),
  );
  app.use(
    "/api/v1/workspaces/:workspaceId/knowledge-base",
    knowledgeBaseRouter(environment),
  );
  app.use(
    "/api/v1/workspaces/:workspaceId/categories",
    categoryRouter(environment),
  );
  app.use(
    "/api/v1/workspaces/:workspaceId/dashboard",
    dashboardRouter(environment),
  );
  app.use(
    "/api/v1/workspaces/:workspaceId/tickets/:ticketId/messages",
    messageRouter(
      environment,
      attachmentStorage ?? createAttachmentStorage(environment),
    ),
  );
  app.use("/api/v1/workspaces/:workspaceId/tickets", ticketRouter(environment));
  app.use(
    "/api/v1/workspaces/:workspaceId/sla-policies",
    slaPolicyRouter(environment),
  );
  app.use("/api/v1/notifications", notificationRouter(environment));
  app.use("/api/v1/workspaces", workspaceRouter(environment));
  app.use("/api/v1/invitations", invitationRouter(environment));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
