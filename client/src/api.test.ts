import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function headersAt(fetchMock: ReturnType<typeof vi.fn>, index: number) {
  return fetchMock.mock.calls[index]?.[1]?.headers as Record<string, string>;
}

describe("API CSRF handling", () => {
  beforeEach(() => {
    sessionStorage.clear();
    document.cookie = "supportdesk_csrf=; Max-Age=0; path=/";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses the CSRF token returned by login for workspace creation", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        json({ user: { id: "admin" }, csrfToken: "valid" }),
      )
      .mockResolvedValueOnce(json({ workspace: { id: "workspace" } }, 201));
    vi.stubGlobal("fetch", fetchMock);

    await api("/auth/login", { method: "POST", body: "{}" });
    await api("/workspaces", { method: "POST", body: "{}" });

    expect(fetchMock.mock.calls[1]?.[1]?.credentials).toBe("include");
    expect(headersAt(fetchMock, 1)["X-CSRF-Token"]).toBe("valid");
  });

  it("recovers a missing token through the authenticated exact-origin bootstrap", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        json(
          {
            error: {
              code: "CSRF_INVALID",
              message: "The CSRF token is missing or invalid.",
            },
          },
          403,
        ),
      )
      .mockResolvedValueOnce(json({ csrfToken: "refreshed" }))
      .mockResolvedValueOnce(json({ workspace: { id: "workspace" } }, 201));
    vi.stubGlobal("fetch", fetchMock);

    await api("/workspaces", { method: "POST", body: "{}" });

    expect(headersAt(fetchMock, 0)["X-CSRF-Token"]).toBeUndefined();
    expect(fetchMock.mock.calls[1]?.[0]).toContain("/api/v1/auth/csrf");
    expect(fetchMock.mock.calls[1]?.[1]?.credentials).toBe("include");
    expect(headersAt(fetchMock, 2)["X-CSRF-Token"]).toBe("refreshed");
  });

  it("replaces an invalid stored token and retries the mutation once", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ csrfToken: "stale" }))
      .mockResolvedValueOnce(
        json(
          {
            error: {
              code: "CSRF_INVALID",
              message: "The CSRF token is missing or invalid.",
            },
          },
          403,
        ),
      )
      .mockResolvedValueOnce(json({ csrfToken: "fresh" }))
      .mockResolvedValueOnce(json({ workspace: { id: "workspace" } }, 201));
    vi.stubGlobal("fetch", fetchMock);

    await api("/auth/login", { method: "POST", body: "{}" });
    await api("/workspaces", { method: "POST", body: "{}" });

    expect(headersAt(fetchMock, 1)["X-CSRF-Token"]).toBe("stale");
    expect(headersAt(fetchMock, 3)["X-CSRF-Token"]).toBe("fresh");
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});
