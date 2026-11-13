import { Router } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import type { Environment } from "../config/env.js";
import { authenticate, requireCsrf } from "../middleware/auth.js";
import { Notification } from "../models/notification.js";
import { asyncRoute, HttpError, validate } from "../utils/http.js";
import { emitNotification } from "../realtime.js";

export function notificationRouter(environment: Environment) {
  const router = Router();
  router.get(
    "/",
    authenticate(environment),
    asyncRoute(async (request, response) => {
      const query = validate(
        z.object({
          page: z.coerce.number().int().min(1).default(1),
          limit: z.coerce.number().int().min(1).max(50).default(20),
        }),
        request.query,
      );
      const filter = { recipientId: request.auth!.user._id };
      const [items, total, unread] = await Promise.all([
        Notification.find(filter)
          .sort({ createdAt: -1 })
          .skip((query.page - 1) * query.limit)
          .limit(query.limit)
          .select(
            "workspaceId ticketId messageId slaEventId type isRead readAt createdAt",
          )
          .lean(),
        Notification.countDocuments(filter),
        Notification.countDocuments({ ...filter, isRead: false }),
      ]);
      response.json({
        notifications: items,
        unread,
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          pages: Math.ceil(total / query.limit),
        },
      });
    }),
  );
  router.patch(
    "/:notificationId/read",
    authenticate(environment),
    requireCsrf(environment),
    asyncRoute(async (request, response) => {
      const notificationId = request.params.notificationId;
      if (
        typeof notificationId !== "string" ||
        !Types.ObjectId.isValid(notificationId)
      )
        throw new HttpError(
          400,
          "VALIDATION_ERROR",
          "Invalid notification ID.",
        );
      const notification = await Notification.findOneAndUpdate(
        {
          _id: request.params.notificationId,
          recipientId: request.auth!.user._id,
        },
        { isRead: true, readAt: new Date() },
        { returnDocument: "after" },
      ).select(
        "workspaceId ticketId messageId slaEventId type isRead readAt createdAt",
      );
      if (!notification)
        throw new HttpError(
          404,
          "NOTIFICATION_NOT_FOUND",
          "Notification not found.",
        );
      emitNotification([request.auth!.user.id]);
      response.json({ notification });
    }),
  );
  return router;
}
