import { Router } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import type { Environment } from "../config/env.js";
import {
  authenticate,
  requireCsrf,
  requireMembership,
  sessionSecret,
} from "../middleware/auth.js";
import { Invitation } from "../models/invitation.js";
import { Membership } from "../models/membership.js";
import { Workspace } from "../models/workspace.js";
import { sendMail } from "../services/mail.js";
import { recordAudit } from "../services/audit.js";
import { asyncRoute, HttpError, validate } from "../utils/http.js";
import { createToken, hashToken, normalizeEmail } from "../utils/security.js";

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(63)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Slug may contain lowercase letters, numbers, and single hyphens.",
  );

export function workspaceRouter(environment: Environment) {
  const router = Router();

  router.get(
    "/by-slug/:slug",
    asyncRoute(async (request, response) => {
      const slug = validate(slugSchema, request.params.slug);
      const workspace = await Workspace.findOne({ slug, status: "active" })
        .select("name slug")
        .lean();
      if (!workspace)
        throw new HttpError(404, "WORKSPACE_NOT_FOUND", "Workspace not found.");
      response.json({
        workspace: {
          id: workspace._id,
          name: workspace.name,
          slug: workspace.slug,
        },
      });
    }),
  );

  router.post(
    "/",
    authenticate(environment),
    requireCsrf(environment),
    asyncRoute(async (request, response) => {
      if (!request.auth!.user.emailVerifiedAt)
        throw new HttpError(
          403,
          "EMAIL_UNVERIFIED",
          "Verify your email before creating a workspace.",
        );
      const data = validate(
        z.object({ name: z.string().trim().min(2).max(100), slug: slugSchema }),
        request.body,
      );
      const mongoSession = await Workspace.startSession();
      let workspaceId = "";
      try {
        await mongoSession.withTransaction(async () => {
          const [workspace] = await Workspace.create(
            [
              {
                name: data.name,
                slug: data.slug,
                createdBy: request.auth!.user._id,
              },
            ],
            { session: mongoSession },
          );
          if (!workspace) throw new Error("Workspace creation failed.");
          workspaceId = workspace.id;
          await Membership.create(
            [
              {
                workspaceId: workspace._id,
                userId: request.auth!.user._id,
                role: "admin",
                status: "active",
                joinedAt: new Date(),
              },
            ],
            { session: mongoSession },
          );
          await recordAudit(
            {
              workspaceId: workspace._id,
              actorId: request.auth!.user._id,
              action: "WORKSPACE_CREATED",
              targetType: "Workspace",
              targetId: workspace._id,
            },
            mongoSession,
          );
        });
      } finally {
        await mongoSession.endSession();
      }
      response.status(201).json({
        workspace: { id: workspaceId, name: data.name, slug: data.slug },
        membership: { role: "admin", status: "active" },
      });
    }),
  );

  router.get(
    "/:workspaceId/members",
    authenticate(environment),
    requireMembership(["admin"]),
    asyncRoute(async (request, response) => {
      const memberships = await Membership.find({
        workspaceId: request.params.workspaceId,
      })
        .populate("userId", "name email")
        .select("userId role status joinedAt")
        .lean();
      response.json({
        members: memberships.map((membership) => ({
          id: membership._id,
          user: membership.userId,
          role: membership.role,
          status: membership.status,
          joinedAt: membership.joinedAt,
        })),
      });
    }),
  );

  router.post(
    "/:workspaceId/invitations",
    authenticate(environment),
    requireCsrf(environment),
    requireMembership(["admin"]),
    asyncRoute(async (request, response) => {
      const { email: rawEmail } = validate(
        z.object({ email: z.email().max(254) }),
        request.body,
      );
      const email = normalizeEmail(rawEmail);
      const existing = await Invitation.exists({
        workspaceId: request.params.workspaceId,
        email,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      });
      if (existing)
        throw new HttpError(
          409,
          "INVITATION_EXISTS",
          "An active invitation already exists for this email.",
        );
      const token = createToken();
      const invitationId = new Types.ObjectId();
      const workspaceId = validate(
        z.string().regex(/^[a-f\d]{24}$/i),
        request.params.workspaceId,
      );
      const expiresAt = new Date(Date.now() + 24 * 60 * 60_000);
      await Invitation.create({
        _id: invitationId,
        workspaceId,
        email,
        role: "agent",
        tokenHash: hashToken(token, sessionSecret(environment)),
        invitedBy: request.auth!.user._id,
        expiresAt,
      });
      const link = `${environment.APP_ORIGIN}/invite/accept?token=${encodeURIComponent(token)}`;
      let mail: Awaited<ReturnType<typeof sendMail>>;
      try {
        mail = await sendMail(environment, {
          to: email,
          subject: "Join a SupportDesk workspace",
          text: link,
        });
      } catch (error) {
        await Invitation.updateOne(
          { _id: invitationId, acceptedAt: null },
          { revokedAt: new Date() },
        );
        throw error;
      }
      await recordAudit({
        workspaceId: new Types.ObjectId(workspaceId),
        actorId: request.auth!.user._id,
        action: "AGENT_INVITED",
        targetType: "Invitation",
        targetId: invitationId,
      });
      response.status(201).json({
        invitation: {
          id: invitationId,
          email,
          role: "agent",
          expiresAt,
        },
        ...(mail.preview && { developmentPreview: mail.preview }),
      });
    }),
  );

  return router;
}
