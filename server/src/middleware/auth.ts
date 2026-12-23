import type { Request, RequestHandler, Response } from "express";
import { Types } from "mongoose";
import type { Environment } from "../config/env.js";
import { Membership } from "../models/membership.js";
import { Session } from "../models/session.js";
import { User } from "../models/user.js";
import { HttpError } from "../utils/http.js";
import { hashToken, tokensMatch } from "../utils/security.js";

export const SESSION_COOKIE = "supportdesk_session";
export const CSRF_COOKIE = "supportdesk_csrf";

function cookieValue(request: Request, name: string): string | undefined {
  const cookie = request.headers.cookie
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return cookie ? decodeURIComponent(cookie.slice(name.length + 1)) : undefined;
}

export function sessionSecret(environment: Environment): string {
  return (
    environment.SESSION_SECRET ?? "development-only-session-secret-change-me"
  );
}

export function authenticate(
  environment: Environment,
  required = true,
): RequestHandler {
  return async (request, _response, next) => {
    try {
      const token = cookieValue(request, SESSION_COOKIE);
      if (!token) {
        if (required)
          throw new HttpError(
            401,
            "UNAUTHENTICATED",
            "Authentication is required.",
          );
        return next();
      }
      const session = await Session.findOne({
        tokenHash: hashToken(token, sessionSecret(environment)),
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      });
      if (!session)
        throw new HttpError(
          401,
          "UNAUTHENTICATED",
          "The session is invalid or expired.",
        );
      const user = await User.findById(session.userId);
      if (!user || user.status !== "active") {
        await Session.updateOne(
          { _id: session._id },
          { revokedAt: new Date() },
        );
        throw new HttpError(
          401,
          "UNAUTHENTICATED",
          "The session is invalid or expired.",
        );
      }
      request.auth = { user, session };
      void Session.updateOne({ _id: session._id }, { lastSeenAt: new Date() });
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function requireCsrf(environment: Environment): RequestHandler {
  return (request, _response, next) => {
    const token = request.get("X-CSRF-Token");
    if (
      !request.auth ||
      !token ||
      !tokensMatch(
        token,
        request.auth.session.csrfTokenHash,
        sessionSecret(environment),
      )
    ) {
      return next(
        new HttpError(
          403,
          "CSRF_INVALID",
          "The CSRF token is missing or invalid.",
        ),
      );
    }
    next();
  };
}

export function requireCsrfWhenAuthenticated(
  environment: Environment,
): RequestHandler {
  const csrf = requireCsrf(environment);
  return (request, response, next) =>
    request.auth ? csrf(request, response, next) : next();
}

export function requireMembership(
  roles?: Array<"admin" | "agent" | "customer">,
): RequestHandler {
  return async (request, _response, next) => {
    try {
      if (!request.auth)
        throw new HttpError(
          401,
          "UNAUTHENTICATED",
          "Authentication is required.",
        );
      if (!Types.ObjectId.isValid(String(request.params.workspaceId)))
        throw new HttpError(
          400,
          "VALIDATION_ERROR",
          "Invalid workspace identifier.",
        );
      const membership = await Membership.findOne({
        workspaceId: request.params.workspaceId,
        userId: request.auth.user._id,
        status: "active",
      });
      if (!membership || (roles && !roles.includes(membership.role)))
        throw new HttpError(
          403,
          "FORBIDDEN",
          "You do not have permission to perform this action.",
        );
      request.membership = membership;
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function setSessionCookie(
  response: Response,
  token: string,
  csrfToken: string,
  environment: Environment,
): void {
  const shared = cookieOptions(environment);
  response.cookie(SESSION_COOKIE, token, {
    ...shared,
    httpOnly: true,
    path: "/api/v1",
    maxAge: environment.SESSION_TTL_HOURS * 60 * 60 * 1000,
  });
  setCsrfCookie(response, csrfToken, environment);
}

function cookieOptions(environment: Environment) {
  return {
    secure: environment.NODE_ENV === "production",
    sameSite: environment.COOKIE_SAME_SITE,
    ...(environment.COOKIE_DOMAIN ? { domain: environment.COOKIE_DOMAIN } : {}),
  } as const;
}

export function setCsrfCookie(
  response: Response,
  csrfToken: string,
  environment: Environment,
): void {
  const shared = cookieOptions(environment);
  response.cookie(CSRF_COOKIE, csrfToken, {
    ...shared,
    httpOnly: false,
    path: "/",
    maxAge: environment.SESSION_TTL_HOURS * 60 * 60 * 1000,
  });
}
