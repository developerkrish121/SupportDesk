import type { Environment } from "../config/env.js";

export type MailMessage = { to: string; subject: string; text: string };

export async function sendMail(
  environment: Environment,
  message: MailMessage,
): Promise<{ preview?: string }> {
  if (!environment.EMAIL_PROVIDER_API_KEY || !environment.EMAIL_FROM) {
    if (environment.NODE_ENV === "production")
      throw new Error("Email provider is not configured.");
    return { preview: message.text };
  }

  const response = await fetch(environment.EMAIL_API_URL, {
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
  });
  if (!response.ok)
    throw new Error(
      `Email provider rejected the request (${response.status}).`,
    );
  return {};
}
