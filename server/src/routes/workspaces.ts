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
import { User } from "../models/user.js";
import { MailDeliveryError, sendMail } from "../services/mail.js";
import { recordAudit } from "../services/audit.js";
import { revokeUserSockets } from "../realtime.js";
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
const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i);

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

  router.get(
    "/:workspaceId/administration",
    authenticate(environment),
    requireMembership(["admin"]),
    asyncRoute(async (request, response) => {
      const [workspace, memberCount] = await Promise.all([
        Workspace.findOne({
          _id: request.params.workspaceId,
          status: "active",
        })
          .select("name slug status createdAt updatedAt")
          .lean(),
        Membership.countDocuments({
          workspaceId: request.params.workspaceId,
          status: "active",
        }),
      ]);
      if (!workspace)
        throw new HttpError(404, "WORKSPACE_NOT_FOUND", "Workspace not found.");
      response.json({ workspace: { ...workspace, memberCount } });
    }),
  );

  router.patch(
    "/:workspaceId",
    authenticate(environment),
    requireCsrf(environment),
    requireMembership(["admin"]),
    asyncRoute(async (request, response) => {
      const data = validate(
        z.object({ name: z.string().trim().min(2).max(100) }).strict(),
        request.body,
      );
      const workspace = await Workspace.findOneAndUpdate(
        { _id: request.params.workspaceId, status: "active" },
        { name: data.name },
        { returnDocument: "after" },
      ).select("name slug status createdAt updatedAt");
      if (!workspace)
        throw new HttpError(404, "WORKSPACE_NOT_FOUND", "Workspace not found.");
      await recordAudit({
        workspaceId: workspace._id,
        actorId: request.auth!.user._id,
        action: "WORKSPACE_UPDATED",
        targetType: "Workspace",
        targetId: workspace._id,
      });
      response.json({ workspace });
    }),
  );

  router.patch(
    "/:workspaceId/members/:membershipId",
    authenticate(environment),
    requireCsrf(environment),
    requireMembership(["admin"]),
    asyncRoute(async (request, response) => {
      const membershipId = validate(
        objectIdSchema,
        request.params.membershipId,
      );
      const data = validate(
        z
          .object({
            role: z.enum(["admin", "agent"]).optional(),
            status: z.enum(["active", "deactivated"]).optional(),
          })
          .strict()
          .refine((value) => Object.keys(value).length > 0),
        request.body,
      );
      const membership = await Membership.findOne({
        _id: membershipId,
        workspaceId: request.params.workspaceId,
        role: { $in: ["admin", "agent"] },
      });
      if (!membership)
        throw new HttpError(
          404,
          "MEMBERSHIP_NOT_FOUND",
          "Membership not found.",
        );
      const removesAdmin =
        membership.role === "admin" &&
        (data.role === "agent" || data.status === "deactivated");
      if (removesAdmin) {
        const admins = await Membership.countDocuments({
          workspaceId: request.params.workspaceId,
          role: "admin",
          status: "active",
        });
        if (admins <= 1)
          throw new HttpError(
            409,
            "LAST_ADMIN",
            "The last active Admin cannot be demoted or deactivated.",
          );
      }
      if (
        membership.userId.equals(request.auth!.user._id) &&
        (data.role === "agent" || data.status === "deactivated")
      )
        throw new HttpError(
          409,
          "SELF_MEMBERSHIP_CHANGE",
          "You cannot demote or deactivate your own membership.",
        );
      if (data.role) membership.role = data.role;
      if (data.status) membership.status = data.status;
      await membership.save();
      await recordAudit({
        workspaceId: membership.workspaceId,
        actorId: request.auth!.user._id,
        action: "MEMBERSHIP_UPDATED",
        targetType: "Membership",
        targetId: membership._id,
      });
      revokeUserSockets(membership.userId.toString());
      response.json({
        membership: {
          id: membership._id,
          role: membership.role,
          status: membership.status,
        },
      });
    }),
  );

  router.get(
    "/:workspaceId/invitations",
    authenticate(environment),
    requireMembership(["admin"]),
    asyncRoute(async (request, response) => {
      const invitations = await Invitation.find({
        workspaceId: request.params.workspaceId,
      })
        .sort({ createdAt: -1 })
        .select("email role expiresAt acceptedAt revokedAt createdAt")
        .lean();
      response.json({
        invitations: invitations.map((invitation) => ({
          id: invitation._id,
          email: invitation.email,
          role: invitation.role,
          expiresAt: invitation.expiresAt,
          createdAt: invitation.createdAt,
          status: invitation.acceptedAt
            ? "accepted"
            : invitation.revokedAt
              ? "cancelled"
              : invitation.expiresAt <= new Date()
                ? "expired"
                : "pending",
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
      const invitedUser = await User.findOne({ email }).select("_id");
      if (
        invitedUser &&
        (await Membership.exists({
          workspaceId: request.params.workspaceId,
          userId: invitedUser._id,
          status: "active",
        }))
      )
        throw new HttpError(
          409,
          "MEMBERSHIP_EXISTS",
          "This user is already an active workspace member.",
        );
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
        if (error instanceof MailDeliveryError)
          throw new HttpError(
            503,
            "EMAIL_DELIVERY_FAILED",
            "Invitation email could not be sent. Please try again later.",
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
        emailDelivery: mail.delivery,
        ...(mail.preview && { developmentPreview: mail.preview }),
      });
    }),
  );

  router.post(
    "/:workspaceId/invitations/:invitationId/resend",
    authenticate(environment),
    requireCsrf(environment),
    requireMembership(["admin"]),
    asyncRoute(async (request, response) => {
      const invitationId = validate(
        objectIdSchema,
        request.params.invitationId,
      );
      const existing = await Invitation.findOne({
        _id: invitationId,
        workspaceId: request.params.workspaceId,
        acceptedAt: null,
        revokedAt: null,
      });
      if (!existing)
        throw new HttpError(
          404,
          "INVITATION_NOT_FOUND",
          "Pending invitation not found.",
        );
      const token = createToken();
      const replacementId = new Types.ObjectId();
      const expiresAt = new Date(Date.now() + 24 * 60 * 60_000);
      existing.revokedAt = new Date();
      await existing.save();
      await Invitation.create({
        _id: replacementId,
        workspaceId: existing.workspaceId,
        email: existing.email,
        role: "agent",
        tokenHash: hashToken(token, sessionSecret(environment)),
        invitedBy: request.auth!.user._id,
        expiresAt,
      });
      const link = `${environment.APP_ORIGIN}/invite/accept?token=${encodeURIComponent(token)}`;
      try {
        const mail = await sendMail(environment, {
          to: existing.email,
          subject: "Join a SupportDesk workspace",
          text: link,
        });
        await recordAudit({
          workspaceId: existing.workspaceId,
          actorId: request.auth!.user._id,
          action: "INVITATION_RESENT",
          targetType: "Invitation",
          targetId: replacementId,
        });
        response.json({
          invitation: {
            id: replacementId,
            email: existing.email,
            role: "agent",
            expiresAt,
          },
          emailDelivery: mail.delivery,
          ...(mail.preview && { developmentPreview: mail.preview }),
        });
      } catch (error) {
        await Invitation.updateOne(
          { _id: replacementId },
          { revokedAt: new Date() },
        );
        existing.revokedAt = null;
        await existing.save();
        if (error instanceof MailDeliveryError)
          throw new HttpError(
            503,
            "EMAIL_DELIVERY_FAILED",
            "Invitation email could not be sent. Please try again later.",
          );
        throw error;
      }
    }),
  );

  router.delete(
    "/:workspaceId/invitations/:invitationId",
    authenticate(environment),
    requireCsrf(environment),
    requireMembership(["admin"]),
    asyncRoute(async (request, response) => {
      const invitationId = validate(
        objectIdSchema,
        request.params.invitationId,
      );
      const invitation = await Invitation.findOneAndUpdate(
        {
          _id: invitationId,
          workspaceId: request.params.workspaceId,
          acceptedAt: null,
          revokedAt: null,
        },
        { revokedAt: new Date() },
        { returnDocument: "after" },
      );
      if (!invitation)
        throw new HttpError(
          404,
          "INVITATION_NOT_FOUND",
          "Pending invitation not found.",
        );
      await recordAudit({
        workspaceId: invitation.workspaceId,
        actorId: request.auth!.user._id,
        action: "INVITATION_CANCELLED",
        targetType: "Invitation",
        targetId: invitation._id,
      });
      response.status(204).end();
    }),
  );

  return router;
}
