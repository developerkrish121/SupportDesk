import "@testing-library/jest-dom/vitest";
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { AppShell, type WorkspaceRole } from "./AppShell";

const mocks = vi.hoisted(() => ({
  api: vi.fn(),
  disconnectRealtime: vi.fn(),
  on: vi.fn(),
  off: vi.fn(),
}));

vi.mock("./api", () => ({ api: mocks.api }));
vi.mock("./realtime", () => ({
  disconnectRealtime: mocks.disconnectRealtime,
  realtime: () => ({ on: mocks.on, off: mocks.off }),
}));

const session = {
  user: {
    name: "Jordan Rivera",
    email: "jordan@example.test",
    emailVerified: true,
  },
  memberships: [{ workspaceId: "workspace-1", role: "admin" }],
};

function Location() {
  const location = useLocation();
  return (
    <output data-testid="location">
      {location.pathname}
      {location.hash}
    </output>
  );
}

function renderShell(role: WorkspaceRole, route = "/workspaces/workspace-1") {
  mocks.api.mockResolvedValue({ unread: 3 });
  return render(
    <MemoryRouter initialEntries={[route]}>
      <Routes>
        <Route
          path="*"
          element={
            <>
              <AppShell
                session={session}
                workspaceId="workspace-1"
                role={role}
                pageTitle="Workspace"
              >
                <p>Workspace content</p>
              </AppShell>
              <Location />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("AppShell", () => {
  it.each([
    ["admin", "Overview", "Team", "Assigned tickets"],
    ["agent", "Dashboard", "Assigned tickets", "Team"],
    ["customer", "My tickets", "Create ticket", "Dashboard"],
  ] as const)(
    "renders authorized %s navigation only",
    async (role, expectedPrimary, expectedSecondary, forbidden) => {
      renderShell(role);
      await waitFor(() => expect(mocks.api).toHaveBeenCalled());
      const sidebar = screen.getByRole("complementary", {
        name: "Workspace navigation",
      });
      const navigation = within(sidebar).getByRole("navigation");
      expect(within(navigation).getByText(expectedPrimary)).toBeInTheDocument();
      expect(
        within(navigation).getByText(expectedSecondary),
      ).toBeInTheDocument();
      expect(within(navigation).queryByText(forbidden)).not.toBeInTheDocument();
    },
  );

  it("marks the current route active and renders workspace and user context", async () => {
    renderShell("admin", "/workspaces/workspace-1/dashboard");
    expect(screen.getByRole("link", { name: "Overview" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getAllByText("Workspace workspace-1").length).toBeGreaterThan(
      0,
    );
    expect(screen.getByText("Jordan Rivera")).toBeInTheDocument();
    expect(
      await screen.findByRole("link", { name: "Notifications, 3 unread" }),
    ).toBeInTheDocument();
  });

  it("keeps Tickets active on a ticket detail route", () => {
    renderShell("agent", "/workspaces/workspace-1/tickets/ticket-7");
    expect(
      screen.getByRole("link", { name: "Assigned tickets" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("treats the workspace root as the default ticket destination", () => {
    renderShell("customer");
    expect(screen.getByRole("link", { name: "My tickets" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("opens and closes the mobile drawer and preserves navigation targets", async () => {
    const user = userEvent.setup();
    renderShell("customer");
    await user.click(screen.getByRole("button", { name: "Open navigation" }));
    const drawer = screen.getByRole("complementary", {
      name: "Mobile workspace navigation",
    });
    expect(drawer).toBeInTheDocument();
    const create = within(drawer).getByRole("link", { name: "Create ticket" });
    expect(create).toHaveAttribute(
      "href",
      "/workspaces/workspace-1#create-ticket",
    );
    await user.click(create);
    expect(
      screen.queryByRole("complementary", {
        name: "Mobile workspace navigation",
      }),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent(
      "/workspaces/workspace-1#create-ticket",
    );
  });

  it("supports the user menu and existing logout workflow", async () => {
    const user = userEvent.setup();
    mocks.api
      .mockResolvedValueOnce({ unread: 0 })
      .mockResolvedValueOnce(undefined);
    renderShell("agent");
    const menuButton = screen.getByRole("button", { name: /Jordan Rivera/ });
    await user.click(menuButton);
    const menu = screen.getByRole("menu");
    expect(within(menu).getByText("jordan@example.test")).toBeInTheDocument();
    await user.click(within(menu).getByRole("menuitem", { name: "Sign out" }));
    expect(mocks.api).toHaveBeenCalledWith("/auth/logout", {
      method: "POST",
      body: "{}",
    });
    expect(mocks.disconnectRealtime).toHaveBeenCalledOnce();
    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent("/login"),
    );
  });

  it("closes menus with Escape", async () => {
    const user = userEvent.setup();
    renderShell("admin");
    await user.click(screen.getByRole("button", { name: /Jordan Rivera/ }));
    expect(screen.getByRole("menu")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("keeps logout failures visible", async () => {
    const user = userEvent.setup();
    mocks.api
      .mockResolvedValueOnce({ unread: 0 })
      .mockRejectedValueOnce(new Error("Sign out unavailable"));
    renderShell("admin");
    await user.click(screen.getByRole("button", { name: /Jordan Rivera/ }));
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Sign out unavailable",
    );
    expect(mocks.disconnectRealtime).not.toHaveBeenCalled();
  });
});
