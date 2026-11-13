const configuredOrigin = import.meta.env.VITE_API_ORIGIN;
if (import.meta.env.PROD && !configuredOrigin)
  throw new Error("VITE_API_ORIGIN is required in production.");
export const API_ORIGIN = configuredOrigin ?? "http://localhost:4000";

function csrfToken(): string | undefined {
  return document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("supportdesk_csrf="))
    ?.split("=")[1];
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const csrf = csrfToken();
  const response = await fetch(`${API_ORIGIN}/api/v1${path}`, {
    ...init,
    credentials: "include",
    headers: {
      ...(init.body instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
      ...(csrf ? { "X-CSRF-Token": decodeURIComponent(csrf) } : {}),
      ...init.headers,
    },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    throw new Error(body?.error?.message ?? "The request failed.");
  }
  return response.status === 204
    ? (undefined as T)
    : ((await response.json()) as T);
}

export function apiUrl(path: string): string {
  return `${API_ORIGIN}/api/v1${path}`;
}
