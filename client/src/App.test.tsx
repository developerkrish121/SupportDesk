import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

const mocks = vi.hoisted(() => ({
  api: vi.fn(),
  on: vi.fn(),
  off: vi.fn(),
}));

vi.mock("./api", () => ({ api: mocks.api }));
vi.mock("./realtime", () => ({
  disconnectRealtime: vi.fn(),
  realtime: () => ({
    connected: false,
    active: false,
    connect: vi.fn(),
    emit: vi.fn(),
    on: mocks.on,
    off: mocks.off,
  }),
}));
vi.mock("./Dashboard", () => ({
  Dashboard: () => <p>Dashboard content</p>,
}));
vi.mock("./WorkspaceTickets", () => ({
  WorkspaceTickets: ({
    role,
    view = "tickets",
  }: {
    role: string;
    view?: string;
  }) => (
    <p>
      {role} {view} content
    </p>
  ),
}));
vi.mock("./KnowledgeBase", () => ({
  KnowledgeBase: () => <p>Knowledge Base content</p>,
  KnowledgeBaseBrowse: () => <p>Knowledge Base browse</p>,
  KnowledgeBaseArticle: () => <p>Knowledge Base article</p>,
}));
vi.mock("./Notifications", () => ({
  Notifications: () => <p>Notifications content</p>,
}));
vi.mock("./SlaAdmin", () => ({ SlaAdmin: () => <p>SLA content</p> }));
vi.mock("./FeedbackAdmin", () => ({
  FeedbackAdmin: () => <p>Feedback content</p>,
}));
vi.mock("./WorkspaceAdmin", () => ({
  WorkspaceAdmin: () => <p>Workspace administration content</p>,
}));

const customerSession = {
  user: { name: "Customer User", emailVerified: true },
  memberships: [{ workspaceId: "workspace-1", role: "customer" }],
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.history.pushState({}, "", "/");
});

vi.stubGlobal("scrollTo", vi.fn());

describe("authenticated route boundaries", () => {
  it("redirects a customer away from the staff dashboard and preserves workspace context", async () => {
    window.history.pushState({}, "", "/workspaces/workspace-1/dashboard");
    mocks.api.mockImplementation((path: string) => {
      if (path === "/auth/session") return Promise.resolve(customerSession);
      if (path.startsWith("/notifications"))
        return Promise.resolve({ unread: 0 });
      return Promise.reject(new Error(`Unexpected request: ${path}`));
    });
    render(<App />);
    expect(
      await screen.findByText("customer tickets content"),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe("/workspaces/workspace-1");
    expect(
      screen.queryByRole("link", { name: "Dashboard" }),
    ).not.toBeInTheDocument();
  });

  it("renders only the active workspace section", async () => {
    window.history.pushState({}, "", "/workspaces/workspace-1#notifications");
    mocks.api.mockImplementation((path: string) => {
      if (path === "/auth/session")
        return Promise.resolve({
          ...customerSession,
          memberships: [{ workspaceId: "workspace-1", role: "admin" }],
        });
      if (path.startsWith("/notifications"))
        return Promise.resolve({ unread: 0 });
      return Promise.reject(new Error(`Unexpected request: ${path}`));
    });
    render(<App />);
    expect(
      await screen.findByText("Notifications content"),
    ).toBeInTheDocument();
    expect(screen.queryByText("admin tickets content")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Knowledge Base content"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("Workspace administration content"),
    ).not.toBeInTheDocument();
  });

  it("selects the requested ticket subview without rendering the queue", async () => {
    window.history.pushState(
      {},
      "",
      "/workspaces/workspace-1#ticket-categories",
    );
    mocks.api.mockImplementation((path: string) => {
      if (path === "/auth/session")
        return Promise.resolve({
          ...customerSession,
          memberships: [{ workspaceId: "workspace-1", role: "admin" }],
        });
      if (path.startsWith("/notifications"))
        return Promise.resolve({ unread: 0 });
      return Promise.reject(new Error(`Unexpected request: ${path}`));
    });
    render(<App />);
    expect(
      await screen.findByText("admin ticket-categories content"),
    ).toBeInTheDocument();
    expect(screen.queryByText("admin tickets content")).not.toBeInTheDocument();
  });

  it("redirects unauthorized workspace sections to the role's tickets", async () => {
    window.history.pushState({}, "", "/workspaces/workspace-1#team");
    mocks.api.mockImplementation((path: string) => {
      if (path === "/auth/session") return Promise.resolve(customerSession);
      if (path.startsWith("/notifications"))
        return Promise.resolve({ unread: 0 });
      return Promise.reject(new Error(`Unexpected request: ${path}`));
    });
    render(<App />);
    expect(
      await screen.findByText("customer tickets content"),
    ).toBeInTheDocument();
    expect(window.location.hash).toBe("#tickets");
  });

  it("resets window scroll only when navigation changes the route", async () => {
    const user = userEvent.setup();
    window.history.pushState({}, "", "/workspaces/workspace-1#tickets");
    mocks.api.mockImplementation((path: string) => {
      if (path === "/auth/session") return Promise.resolve(customerSession);
      if (path.startsWith("/notifications"))
        return Promise.resolve({ unread: 0 });
      return Promise.reject(new Error(`Unexpected request: ${path}`));
    });
    render(<App />);
    await screen.findByText("customer tickets content");
    const scrollTo = vi.mocked(window.scrollTo);
    scrollTo.mockClear();
    await user.click(screen.getByRole("link", { name: "Knowledge Base" }));
    expect(
      await screen.findByText("Knowledge Base browse"),
    ).toBeInTheDocument();
    expect(scrollTo).toHaveBeenCalledWith({
      top: 0,
      left: 0,
      behavior: "auto",
    });
  });

  it("shows an unavailable state for a workspace outside the active memberships", async () => {
    window.history.pushState({}, "", "/workspaces/other-workspace");
    mocks.api.mockResolvedValue({
      ...customerSession,
      memberships: [],
    });
    render(<App />);
    expect(
      await screen.findByRole("heading", { name: "Workspace unavailable" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Workspace access is unavailable",
    );
  });

  it("returns expired sessions to sign in", async () => {
    window.history.pushState({}, "", "/workspaces/workspace-1");
    mocks.api.mockRejectedValue(new Error("Session expired"));
    render(<App />);
    expect(
      await screen.findByRole("heading", { name: "Welcome back" }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe("/login");
  });
});

describe("route polish", () => {
  it("renders a real 404 page without redirecting an unknown URL", async () => {
    window.history.pushState({}, "", "/missing-page");
    mocks.api.mockRejectedValue(new Error("Not authenticated"));
    render(<App />);
    expect(
      screen.getByRole("heading", { name: "Page not found" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Return home" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(window.location.pathname).toBe("/missing-page");
    expect(document.title).toBe("Page not found | SupportDesk");
  });

  it("uses the workspace selector as the authenticated 404 recovery route", async () => {
    window.history.pushState({}, "", "/still-missing");
    mocks.api.mockResolvedValue(customerSession);
    render(<App />);
    expect(
      await screen.findByRole("link", { name: "Go to your workspaces" }),
    ).toHaveAttribute("href", "/app");
  });

  it("updates route metadata during client navigation", async () => {
    const user = userEvent.setup();
    window.history.pushState({}, "", "/");
    render(<App />);
    expect(document.title).toBe(
      "SupportDesk | Secure customer support workspace",
    );
    await user.click(screen.getAllByRole("link", { name: "Sign in" }).at(0)!);
    expect(
      await screen.findByRole("heading", { name: "Welcome back" }),
    ).toBeInTheDocument();
    expect(document.title).toBe("Sign in | SupportDesk");
  });
});
