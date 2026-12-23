import type { Environment } from "../config/env.js";

export type MailMessage = { to: string; subject: string; text: string };
export class MailDeliveryError extends Error {}

const DEFAULT_MAIL_TIMEOUT_MS = 10_000;

export async function sendMail(
  environment: Environment,
  message: MailMessage,
  options: { fetcher?: typeof fetch; timeoutMs?: number } = {},
): Promise<{ delivery: "preview" | "provider"; preview?: string }> {
  if (environment.NODE_ENV === "development")
    return { delivery: "preview", preview: message.text };
  if (!environment.EMAIL_PROVIDER_API_KEY || !environment.EMAIL_FROM) {
    if (environment.NODE_ENV === "production")
      throw new Error("Email provider is not configured.");
    return { delivery: "preview", preview: message.text };
  }

  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? DEFAULT_MAIL_TIMEOUT_MS,
  );
  let response: Response;
  try {
    response = await (options.fetcher ?? fetch)(environment.EMAIL_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${environment.EMAIL_PROVIDER_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: environment.EMAIL_FROM,
        to: [message.to],
        subject: message.subject,
        text: message.text,
      }),
      signal: controller.signal,
    });
  } catch {
    throw new MailDeliveryError("Email delivery is unavailable.");
  } finally {
    clearTimeout(timeout);
  }
  if (!response.ok)
    throw new MailDeliveryError("Email delivery is unavailable.");
  return { delivery: "provider" };
}
