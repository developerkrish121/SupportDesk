import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import type { Environment } from "../config/env.js";
import {
  authenticate,
  requireCsrfWhenAuthenticated,
  sessionSecret,
} from "../middleware/auth.js";
import { Invitation } from "../models/invitation.js";
import { Membership } from "../models/membership.js";
import { User } from "../models/user.js";
import { asyncRoute, HttpError, validate } from "../utils/http.js";
import { recordAudit } from "../services/audit.js";
import { hashPassword, hashToken } from "../utils/security.js";

export function invitationRouter(environment: Environment) {
  const router = Router();
  const limiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => environment.NODE_ENV === "test",
  });
  router.post(
    "/accept",
    limiter,
    authenticate(environment, false),
    requireCsrfWhenAuthenticated(environment),
    asyncRoute(async (request, response) => {
      const data = validate(
        z.object({
          token: z.string().min(20),
          name: z.string().trim().min(2).max(100).optional(),
          password: z
            .string()
            .min(10)
            .max(128)
            .regex(/[a-z]/)
            .regex(/[A-Z]/)
            .regex(/\d/)
            .optional(),
        }),
        request.body,
      );
      const invitation = await Invitation.findOne({
        tokenHash: hashToken(data.token, sessionSecret(environment)),
        role: "agent",
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      });
      if (!invitation)
        throw new HttpError(
          400,
          "INVITATION_INVALID",
          "The invitation is invalid or expired.",
        );
      let user = request.auth?.user;
      if (!user) {
        if (!data.name || !data.password)
          throw new HttpError(
            401,
            "UNAUTHENTICATED",
            "Sign in or provide registration details to accept the invitation.",
          );
        const existing = await User.findOne({ email: invitation.email });
        if (existing)
          throw new HttpError(
            401,
            "UNAUTHENTICATED",
            "Sign in to accept this invitation.",
          );
        user = await User.create({
          name: data.name,
          email: invitation.email,
          passwordHash: await hashPassword(data.password),
          emailVerifiedAt: new Date(),
        });
      }
      if (user.email !== invitation.email)
        throw new HttpError(
          403,
          "INVITATION_EMAIL_MISMATCH",
          "This invitation belongs to another email address.",
        );
      const mongoSession = await Invitation.startSession();
      try {
        await mongoSession.withTransaction(async () => {
          const consumed = await Invitation.findOneAndUpdate(
            {
              _id: invitation._id,
              acceptedAt: null,
              revokedAt: null,
              expiresAt: { $gt: new Date() },
            },
            { acceptedAt: new Date() },
            { session: mongoSession, returnDocument: "after" },
          );
          if (!consumed)
            throw new HttpError(
              400,
              "INVITATION_INVALID",
              "The invitation has already been used.",
            );
          await Membership.updateOne(
            { workspaceId: invitation.workspaceId, userId: user!._id },
            {
              $setOnInsert: {
                role: "agent",
                status: "active",
                joinedAt: new Date(),
              },
            },
            { upsert: true, session: mongoSession },
          );
          await recordAudit(
            {
              workspaceId: invitation.workspaceId,
              actorId: user!._id,
              action: "INVITATION_ACCEPTED",
              targetType: "Invitation",
              targetId: invitation._id,
            },
            mongoSession,
          );
        });
      } finally {
        await mongoSession.endSession();
      }
      response.json({
        message: "Invitation accepted.",
        workspaceId: invitation.workspaceId,
      });
    }),
  );
  return router;
}
