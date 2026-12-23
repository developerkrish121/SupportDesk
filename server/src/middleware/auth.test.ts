import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { NextFunction, Request, Response } from "express";
import type { Environment } from "../config/env.js";
import { HttpError } from "../utils/http.js";
import { hashToken } from "../utils/security.js";
import { requireCsrf, sessionSecret } from "./auth.js";

const environment: Environment = {
  NODE_ENV: "test",
  PORT: 4000,
  MONGODB_URI: "mongodb://localhost:27017/supportdesk_test",
  APP_ORIGIN: "http://localhost:5173",
  API_ORIGIN: "http://localhost:4000",
  TRUST_PROXY_HOPS: 0,
  COOKIE_SAME_SITE: "lax",
};

function checkCsrf(header?: string): unknown {
  const rawToken = "valid-csrf-token";
  const request = {
    get: (name: string) => (name === "X-CSRF-Token" ? header : undefined),
    auth: {
      session: {
        csrfTokenHash: hashToken(rawToken, sessionSecret(environment)),
      },
    },
  } as unknown as Request;
  let nextValue: unknown;
  requireCsrf(environment)(
    request,
    {} as Response,
    ((value?: unknown) => {
      nextValue = value;
    }) as NextFunction,
  );
  return nextValue;
}

describe("CSRF middleware", () => {
  it("rejects a missing CSRF token", () => {
    const error = checkCsrf();
    assert(error instanceof HttpError);
    assert.equal(error.status, 403);
    assert.equal(error.code, "CSRF_INVALID");
  });

  it("rejects an invalid CSRF token", () => {
    const error = checkCsrf("invalid-csrf-token");
    assert(error instanceof HttpError);
    assert.equal(error.status, 403);
    assert.equal(error.code, "CSRF_INVALID");
  });

  it("accepts the session-bound CSRF token", () => {
    assert.equal(checkCsrf("valid-csrf-token"), undefined);
  });
});
