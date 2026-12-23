import { Router } from "express";
import rateLimit from "express-rate-limit";
import { MongoServerError } from "mongodb";
import { Types } from "mongoose";
import { z } from "zod";
import type { Environment } from "../config/env.js";
import {
  authenticate,
  CSRF_COOKIE,
  requireCsrf,
  SESSION_COOKIE,
  sessionSecret,
  setCsrfCookie,
  setSessionCookie,
} from "../middleware/auth.js";
import { EmailToken } from "../models/email-token.js";
import { Membership } from "../models/membership.js";
import { Session } from "../models/session.js";
import { User } from "../models/user.js";
import { Workspace } from "../models/workspace.js";
import { revokeSessionSockets, revokeUserSockets } from "../realtime.js";
import { MailDeliveryError, sendMail } from "../services/mail.js";
import { asyncRoute, HttpError, validate } from "../utils/http.js";
import {
  createToken,
  hashPassword,
  hashToken,
  normalizeEmail,
  verifyPassword,
} from "../utils/security.js";

const password = z
  .string()
  .min(10, "Password must be at least 10 characters.")
  .max(128)
  .regex(/[a-z]/, "Password needs a lowercase letter.")
  .regex(/[A-Z]/, "Password needs an uppercase letter.")
  .regex(/\d/, "Password needs a number.");
const registration = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.email().max(254),
  password,
});

function emailInUseError(
  message = "An account already exists for this email.",
) {
  return new HttpError(409, "EMAIL_IN_USE", message);
}

function isDuplicateEmail(error: unknown): boolean {
  if (!(error instanceof MongoServerError) || error.code !== 11000)
    return false;
  const details = error as MongoServerError & {
    keyPattern?: Record<string, unknown>;
    keyValue?: Record<string, unknown>;
  };
  return Boolean(details.keyPattern?.email || details.keyValue?.email);
}

function userDto(user: InstanceType<typeof User>) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    emailVerified: Boolean(user.emailVerifiedAt),
    status: user.status,
  };
}

async function issueEmailToken(
  environment: Environment,
  userId: Types.ObjectId,
  email: string,
  purpose: "email_verification" | "password_reset",
  workspaceId?: Types.ObjectId,
) {
  const token = createToken();
  const expiresAt = new Date(
    Date.now() + (purpose === "password_reset" ? 60 : 24 * 60) * 60_000,
  );
  const emailToken = await EmailToken.create({
    userId,
    workspaceId,
    purpose,
    tokenHash: hashToken(token, sessionSecret(environment)),
    expiresAt,
  });
  const path = purpose === "password_reset" ? "reset-password" : "verify-email";
  const link = `${environment.APP_ORIGIN}/${path}?token=${encodeURIComponent(token)}`;
  try {
    return await sendMail(environment, {
      to: email,
      subject:
        purpose === "password_reset"
          ? "Reset your SupportDesk password"
          : "Verify your SupportDesk email",
      text: link,
    });
  } catch (error) {
    await EmailToken.deleteOne({ _id: emailToken._id });
    throw error;
  }
}

async function replaceVerificationToken(
  environment: Environment,
  userId: Types.ObjectId,
  email: string,
  workspaceId?: Types.ObjectId,
) {
  const token = createToken();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60_000);
  const link = `${environment.APP_ORIGIN}/verify-email?token=${encodeURIComponent(token)}`;
  const mail = await sendMail(environment, {
    to: email,
    subject: "Verify your SupportDesk email",
    text: link,
  });
  const session = await EmailToken.startSession();
  try {
    await session.withTransaction(async () => {
      await EmailToken.updateMany(
        { userId, purpose: "email_verification", consumedAt: null },
        { consumedAt: new Date() },
        { session },
      );
      await EmailToken.create(
        [
          {
            userId,
            workspaceId,
            purpose: "email_verification",
            tokenHash: hashToken(token, sessionSecret(environment)),
            expiresAt,
          },
        ],
        { session },
      );
    });
  } finally {
    await session.endSession();
  }
  return mail;
}

function logMailFailure(requestId: string, flow: string): void {
  console.error(
    JSON.stringify({
      level: "error",
      event: "email_delivery_failed",
      requestId,
      flow,
    }),
  );
}

async function createSession(environment: Environment, userId: Types.ObjectId) {
  const token = createToken();
  const csrfToken = createToken();
  await Session.create({
    userId,
    tokenHash: hashToken(token, sessionSecret(environment)),
    csrfTokenHash: hashToken(csrfToken, sessionSecret(environment)),
    expiresAt: new Date(Date.now() + environment.SESSION_TTL_HOURS * 3_600_000),
  });
  return { token, csrfToken };
}

export function authRouter(environment: Environment) {
  const router = Router();
  const limiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => environment.NODE_ENV === "test",
  });

  router.post(
    "/admin/register",
    limiter,
    asyncRoute(async (request, response) => {
      const data = validate(registration, request.body);
      const email = normalizeEmail(data.email);
      if (await User.exists({ email })) throw emailInUseError();
      let user: InstanceType<typeof User>;
      try {
        user = await User.create({
          name: data.name,
          email,
          passwordHash: await hashPassword(data.password),
        });
      } catch (error) {
        if (isDuplicateEmail(error)) throw emailInUseError();
        throw error;
      }
      response.status(201).json({
        user: userDto(user),
        message: "Registration succeeded. You can sign in now.",
      });
    }),
  );

  router.post(
    "/customer/register",
    limiter,
    asyncRoute(async (request, response) => {
      const data = validate(
        registration.extend({ workspaceSlug: z.string().min(2).max(63) }),
        request.body,
      );
      const workspace = await Workspace.findOne({
        slug: data.workspaceSlug.toLowerCase(),
        status: "active",
      });
      if (!workspace)
        throw new HttpError(404, "WORKSPACE_NOT_FOUND", "Workspace not found.");
      const email = normalizeEmail(data.email);
      let user = await User.findOne({ email }).select("+passwordHash");
      if (user) {
        if (
          await Membership.exists({
            userId: user._id,
            role: { $in: ["admin", "agent"] },
          })
        )
          throw new HttpError(
            409,
            "EMAIL_IN_USE",
            "This email belongs to an existing staff account. Sign in instead.",
          );
        if (!(await verifyPassword(user.passwordHash, data.password)))
          throw new HttpError(
            409,
            "EMAIL_IN_USE",
            "Sign in to use this existing account.",
          );
      }
      if (user) {
        const membership = await Membership.findOne({
          workspaceId: workspace._id,
          userId: user._id,
        });
        if (membership?.status === "deactivated")
          throw new HttpError(
            409,
            "MEMBERSHIP_DEACTIVATED",
            "Customer access to this workspace is deactivated. Contact a workspace administrator.",
          );
        if (!membership)
          try {
            await Membership.updateOne(
              { workspaceId: workspace._id, userId: user._id },
              {
                $setOnInsert: {
                  role: "customer",
                  status: "active",
                  joinedAt: new Date(),
                },
              },
              { upsert: true },
            );
          } catch (error) {
            if (!(error instanceof MongoServerError) || error.code !== 11000)
              throw error;
            const concurrent = await Membership.findOne({
              workspaceId: workspace._id,
              userId: user._id,
            });
            if (concurrent?.status === "deactivated")
              throw new HttpError(
                409,
                "MEMBERSHIP_DEACTIVATED",
                "Customer access to this workspace is deactivated. Contact a workspace administrator.",
              );
            if (concurrent?.role !== "customer") throw error;
          }
      } else {
        const passwordHash = await hashPassword(data.password);
        const mongoSession = await User.startSession();
        try {
          await mongoSession.withTransaction(async () => {
            const [created] = await User.create(
              [
                {
                  name: data.name,
                  email,
                  passwordHash,
                },
              ],
              { session: mongoSession },
            );
            if (!created) throw new Error("Customer creation failed.");
            user = created;
            await Membership.create(
              [
                {
                  workspaceId: workspace._id,
                  userId: created._id,
                  role: "customer",
                  status: "active",
                  joinedAt: new Date(),
                },
              ],
              { session: mongoSession },
            );
          });
        } catch (error) {
          if (isDuplicateEmail(error))
            throw emailInUseError(
              "An account already exists for this email. Sign in instead.",
            );
          throw error;
        } finally {
          await mongoSession.endSession();
        }
      }
      if (!user) throw new Error("Customer creation failed.");
      response.status(201).json({
        user: userDto(user),
        workspace: {
          id: workspace.id,
          name: workspace.name,
          slug: workspace.slug,
        },
        message: "Customer access is ready. You can sign in now.",
      });
    }),
  );

  router.post(
    "/login",
    limiter,
    asyncRoute(async (request, response) => {
      const data = validate(
        z.object({ email: z.email(), password: z.string().min(1) }),
        request.body,
      );
      const user = await User.findOne({
        email: normalizeEmail(data.email),
      }).select("+passwordHash");
      if (!user || !(await verifyPassword(user.passwordHash, data.password)))
        throw new HttpError(
          401,
          "INVALID_CREDENTIALS",
          "Email or password is incorrect.",
        );
      if (user.status !== "active")
        throw new HttpError(
          401,
          "INVALID_CREDENTIALS",
          "Email or password is incorrect.",
        );
      const session = await createSession(environment, user._id);
      setSessionCookie(response, session.token, session.csrfToken, environment);
      response.json({ user: userDto(user), csrfToken: session.csrfToken });
    }),
  );

  router.get(
    "/session",
    authenticate(environment),
    asyncRoute(async (request, response) => {
      const memberships = await Membership.find({
        userId: request.auth!.user._id,
        status: "active",
      })
        .select("workspaceId role status")
        .lean();
      response.json({ user: userDto(request.auth!.user), memberships });
    }),
  );

  router.get(
    "/csrf",
    authenticate(environment),
    asyncRoute(async (request, response) => {
      if (request.get("Origin") !== environment.APP_ORIGIN)
        throw new HttpError(
          403,
          "CSRF_ORIGIN_INVALID",
          "The request origin is not allowed.",
        );
      const csrfToken = createToken();
      const result = await Session.updateOne(
        { _id: request.auth!.session._id, revokedAt: null },
        { csrfTokenHash: hashToken(csrfToken, sessionSecret(environment)) },
      );
      if (result.matchedCount !== 1)
        throw new HttpError(
          401,
          "UNAUTHENTICATED",
          "The session is invalid or expired.",
        );
      setCsrfCookie(response, csrfToken, environment);
      response.set("Cache-Control", "no-store");
      response.json({ csrfToken });
    }),
  );

  router.post(
    "/logout",
    authenticate(environment),
    requireCsrf(environment),
    asyncRoute(async (request, response) => {
      await Session.updateOne(
        { _id: request.auth!.session._id },
        { revokedAt: new Date() },
      );
      revokeSessionSockets(request.auth!.session.id);
      const cookieOptions = {
        secure: environment.NODE_ENV === "production",
        sameSite: environment.COOKIE_SAME_SITE,
        ...(environment.COOKIE_DOMAIN
          ? { domain: environment.COOKIE_DOMAIN }
          : {}),
      } as const;
      response.clearCookie(SESSION_COOKIE, {
        ...cookieOptions,
        path: "/api/v1",
      });
      response.clearCookie(CSRF_COOKIE, { ...cookieOptions, path: "/" });
      response.status(204).end();
    }),
  );

  router.post(
    "/email/verify",
    limiter,
    asyncRoute(async (request, response) => {
      const { token } = validate(
        z.object({ token: z.string().min(20) }),
        request.body,
      );
      const record = await EmailToken.findOneAndUpdate(
        {
          tokenHash: hashToken(token, sessionSecret(environment)),
          purpose: "email_verification",
          consumedAt: null,
          expiresAt: { $gt: new Date() },
        },
        { consumedAt: new Date() },
        { returnDocument: "after" },
      );
      if (!record)
        throw new HttpError(
          400,
          "TOKEN_INVALID",
          "The verification token is invalid or expired.",
        );
      await User.updateOne(
        { _id: record.userId, emailVerifiedAt: null },
        { emailVerifiedAt: new Date() },
      );
      if (record.workspaceId)
        await Membership.updateOne(
          { workspaceId: record.workspaceId, userId: record.userId },
          {
            $setOnInsert: {
              role: "customer",
              status: "active",
              joinedAt: new Date(),
            },
          },
          { upsert: true },
        );
      response.json({ message: "Email verified." });
    }),
  );

  router.post(
    "/email/resend",
    limiter,
    asyncRoute(async (request, response) => {
      const { email } = validate(z.object({ email: z.email() }), request.body);
      const user = await User.findOne({
        email: normalizeEmail(email),
        emailVerifiedAt: null,
      });
      let preview: string | undefined;
      if (user) {
        const previous = await EmailToken.findOne({
          userId: user._id,
          purpose: "email_verification",
          consumedAt: null,
        }).sort({ createdAt: -1 });
        try {
          preview = (
            await replaceVerificationToken(
              environment,
              user._id,
              user.email,
              previous?.workspaceId ?? undefined,
            )
          ).preview;
        } catch (error) {
          if (!(error instanceof MailDeliveryError)) throw error;
          logMailFailure(request.requestId, "email_verification_resend");
        }
      }
      response.json({
        message:
          "If the account is eligible and email delivery is available, a verification message will be sent.",
        ...(preview && { developmentPreview: preview }),
      });
    }),
  );

  router.post(
    "/password/forgot",
    limiter,
    asyncRoute(async (request, response) => {
      const { email } = validate(z.object({ email: z.email() }), request.body);
      const user = await User.findOne({
        email: normalizeEmail(email),
        status: "active",
      });
      let preview: string | undefined;
      if (user)
        try {
          preview = (
            await issueEmailToken(
              environment,
              user._id,
              user.email,
              "password_reset",
            )
          ).preview;
        } catch (error) {
          if (!(error instanceof MailDeliveryError)) throw error;
          logMailFailure(request.requestId, "password_reset_request");
        }
      response.json({
        message:
          "If an account exists and email delivery is available, password reset instructions will be sent.",
        ...(preview && { developmentPreview: preview }),
      });
    }),
  );

  router.post(
    "/password/reset",
    limiter,
    asyncRoute(async (request, response) => {
      const data = validate(
        z.object({ token: z.string().min(20), password }),
        request.body,
      );
      const record = await EmailToken.findOneAndUpdate(
        {
          tokenHash: hashToken(data.token, sessionSecret(environment)),
          purpose: "password_reset",
          consumedAt: null,
          expiresAt: { $gt: new Date() },
        },
        { consumedAt: new Date() },
        { returnDocument: "after" },
      );
      if (!record)
        throw new HttpError(
          400,
          "TOKEN_INVALID",
          "The reset token is invalid or expired.",
        );
      await User.updateOne(
        { _id: record.userId },
        { passwordHash: await hashPassword(data.password) },
      );
      await Promise.all([
        Session.updateMany(
          { userId: record.userId, revokedAt: null },
          { revokedAt: new Date() },
        ),
        EmailToken.updateMany(
          {
            userId: record.userId,
            purpose: "password_reset",
            consumedAt: null,
          },
          { consumedAt: new Date() },
        ),
      ]);
      revokeUserSockets(record.userId.toString());
      response.json({
        message: "Password reset succeeded. Sign in with the new password.",
      });
    }),
  );

  return router;
}
