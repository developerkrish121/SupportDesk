import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Environment } from "../config/env.js";
import { MailDeliveryError, sendMail } from "./mail.js";

const baseEnvironment = {
  NODE_ENV: "development",
  PORT: 4000,
  MONGODB_URI: "mongodb://localhost/supportdesk-development",
  APP_ORIGIN: "http://localhost:5173",
  API_ORIGIN: "http://localhost:4000",
  TRUST_PROXY_HOPS: 0,
  COOKIE_SAME_SITE: "lax",
  SESSION_TTL_HOURS: 168,
  EMAIL_API_URL: "https://api.resend.com/emails",
} satisfies Environment;

describe("mail delivery status", () => {
  it("returns a development preview when email delivery is not configured", async () => {
    const result = await sendMail(baseEnvironment, {
      to: "agent@example.test",
      subject: "Invitation",
      text: "development invitation link",
    });

    assert.deepEqual(result, {
      delivery: "preview",
      preview: "development invitation link",
    });
  });

  it("always previews in development without contacting a configured provider", async (context) => {
    const originalFetch = globalThis.fetch;
    context.after(() => {
      globalThis.fetch = originalFetch;
    });
    globalThis.fetch = async () => {
      throw new Error("The provider must not be contacted in development.");
    };

    const result = await sendMail(
      {
        ...baseEnvironment,
        EMAIL_PROVIDER_API_KEY: "configured-provider-key",
        EMAIL_FROM: "support@example.test",
      },
      {
        to: "customer@example.test",
        subject: "Verify email",
        text: "http://localhost:5173/verify-email?token=development-token",
      },
    );

    assert.deepEqual(result, {
      delivery: "preview",
      preview: "http://localhost:5173/verify-email?token=development-token",
    });
  });

  it("reports provider acceptance without returning message content", async (context) => {
    const originalFetch = globalThis.fetch;
    context.after(() => {
      globalThis.fetch = originalFetch;
    });
    let requestBody = "";
    globalThis.fetch = async (_input, init) => {
      requestBody = String(init?.body);
      return new Response(null, { status: 202 });
    };

    const result = await sendMail(
      {
        ...baseEnvironment,
        NODE_ENV: "test",
        EMAIL_PROVIDER_API_KEY: "test-provider-key",
        EMAIL_FROM: "support@example.test",
      },
      {
        to: "agent@example.test",
        subject: "Invitation",
        text: "provider invitation link",
      },
    );

    assert.deepEqual(result, { delivery: "provider" });
    assert.match(requestBody, /agent@example\.test/);
  });

  it("never returns preview content for production provider delivery", async (context) => {
    const originalFetch = globalThis.fetch;
    context.after(() => {
      globalThis.fetch = originalFetch;
    });
    globalThis.fetch = async () => new Response(null, { status: 202 });

    const result = await sendMail(
      {
        ...baseEnvironment,
        NODE_ENV: "production",
        EMAIL_PROVIDER_API_KEY: "production-provider-key",
        EMAIL_FROM: "support@example.test",
      },
      {
        to: "customer@example.test",
        subject: "Verify email",
        text: "https://supportdesk.example/verify-email?token=production-token",
      },
    );

    assert.deepEqual(result, { delivery: "provider" });
    assert.equal(result.preview, undefined);
  });

  it("maps provider rejections without exposing provider details", async () => {
    await assert.rejects(
      sendMail(
        {
          ...baseEnvironment,
          NODE_ENV: "test",
          EMAIL_PROVIDER_API_KEY: "test-provider-key",
          EMAIL_FROM: "support@example.test",
        },
        { to: "agent@example.test", subject: "Invite", text: "safe link" },
        {
          fetcher: async () => new Response("provider secret", { status: 503 }),
        },
      ),
      (error: unknown) =>
        error instanceof MailDeliveryError &&
        error.message === "Email delivery is unavailable.",
    );
  });

  it("bounds stalled provider requests", async () => {
    const stalled = ((_input: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) =>
        init?.signal?.addEventListener("abort", () =>
          reject(new Error("aborted")),
        ),
      )) as typeof fetch;
    await assert.rejects(
      sendMail(
        {
          ...baseEnvironment,
          NODE_ENV: "test",
          EMAIL_PROVIDER_API_KEY: "test-provider-key",
          EMAIL_FROM: "support@example.test",
        },
        { to: "agent@example.test", subject: "Invite", text: "safe link" },
        { fetcher: stalled, timeoutMs: 10 },
      ),
      MailDeliveryError,
    );
  });
});
