import { Router } from "express";
import { Types } from "mongoose";
import type { Environment } from "../config/env.js";
import { authenticate, requireMembership } from "../middleware/auth.js";
import { dashboardData } from "../services/analytics.js";
import { dashboardPeriod } from "../utils/dashboard-period.js";
import { asyncRoute } from "../utils/http.js";

export function dashboardRouter(environment: Environment) {
  const router = Router({ mergeParams: true });
  router.get(
    "/admin",
    authenticate(environment),
    requireMembership(["admin"]),
    asyncRoute(async (request, response) => {
      const period = dashboardPeriod(request.query);
      response.json(
        await dashboardData(
          {
            workspaceId: new Types.ObjectId(
              request.params.workspaceId as string,
            ),
          },
          period,
          "admin",
        ),
      );
    }),
  );
  router.get(
    "/agent",
    authenticate(environment),
    requireMembership(["agent"]),
    asyncRoute(async (request, response) => {
      const period = dashboardPeriod(request.query);
      response.json(
        await dashboardData(
          {
            workspaceId: request.membership!.workspaceId,
            assigneeId: request.membership!._id,
          },
          period,
          "agent",
        ),
      );
    }),
  );
  return router;
}
