const configuredOrigin = import.meta.env.VITE_API_ORIGIN;
if (import.meta.env.PROD && !configuredOrigin)
  throw new Error("VITE_API_ORIGIN is required in production.");
export const API_ORIGIN = configuredOrigin ?? "http://localhost:4000";
const CSRF_STORAGE_KEY = "supportdesk_csrf";

function csrfToken(): string | undefined {
  const cookie = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("supportdesk_csrf="))
    ?.split("=")[1];
  if (cookie) return decodeURIComponent(cookie);
  try {
    return sessionStorage.getItem(CSRF_STORAGE_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

function rememberCsrfToken(token?: string): void {
  try {
    if (token) sessionStorage.setItem(CSRF_STORAGE_KEY, token);
    else sessionStorage.removeItem(CSRF_STORAGE_KEY);
  } catch {
    // Storage can be unavailable in privacy-restricted browser contexts.
  }
}

async function refreshCsrfToken(): Promise<string> {
  const response = await fetch(`${API_ORIGIN}/api/v1/auth/csrf`, {
    credentials: "include",
  });
  const body = (await response.json().catch(() => null)) as {
    csrfToken?: string;
    error?: { message?: string };
  } | null;
  if (!response.ok || !body?.csrfToken)
    throw new Error(body?.error?.message ?? "Unable to refresh CSRF token.");
  rememberCsrfToken(body.csrfToken);
  return body.csrfToken;
}

function request(path: string, init: RequestInit, csrf?: string) {
  return fetch(`${API_ORIGIN}/api/v1${path}`, {
    ...init,
    credentials: "include",
    headers: {
      ...(init.body instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
        ...init.headers,
      ...(csrf ? { "X-CSRF-Token": csrf } : {}),
    },
  });
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response = await request(path, init, csrfToken());
  if (response.status === 403) {
    const failure = (await response
      .clone()
      .json()
      .catch(() => null)) as {
      error?: { code?: string };
    } | null;
    if (failure?.error?.code === "CSRF_INVALID")
      response = await request(path, init, await refreshCsrfToken());
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    if (response.status === 401) rememberCsrfToken();
    throw new Error(body?.error?.message ?? "The request failed.");
  }
  if (response.status === 204) {
    if (path === "/auth/logout") rememberCsrfToken();
    return undefined as T;
  }
  const body = (await response.json()) as T & { csrfToken?: string };
  if (body?.csrfToken) rememberCsrfToken(body.csrfToken);
  return body;
}

export function apiUrl(path: string): string {
  return `${API_ORIGIN}/api/v1${path}`;
}
