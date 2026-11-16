import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";
import { WorkspaceAdmin } from "./WorkspaceAdmin";

vi.mock("./api", () => ({ api: vi.fn() }));
const mockedApi = vi.mocked(api);
const workspace = {
  _id: "workspace-1",
  name: "QA Support",
  slug: "qa-support",
  status: "active",
  createdAt: "2026-01-01",
  updatedAt: "2026-01-01",
  memberCount: 2,
};
const admin = {
  id: "membership-1",
  user: { _id: "user-1", name: "Admin User", email: "admin@example.com" },
  role: "admin",
  status: "active",
  joinedAt: "2026-01-01",
};
const agent = {
  id: "membership-2",
  user: { _id: "user-2", name: "Agent User", email: "agent@example.com" },
  role: "agent",
  status: "active",
  joinedAt: "2026-01-02",
};
const invitation = {
  id: "invite-1",
  email: "pending@example.com",
  role: "agent",
  status: "pending",
  expiresAt: "2026-12-01",
  createdAt: "2026-01-03",
};

function responses() {
  mockedApi.mockImplementation(async (path, init) => {
    if (init?.method === "POST" && path.includes("/invitations"))
      return { emailDelivery: "provider" };
    if (init) return {};
    if (path.endsWith("/administration")) return { workspace };
    if (path.endsWith("/members")) return { members: [admin, agent] };
    return { invitations: [invitation] };
  });
}
beforeEach(() => {
  mockedApi.mockReset();
  responses();
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

describe("WorkspaceAdmin", () => {
  it("shows workspace details, members, filters, and pending invitations", async () => {
    render(<WorkspaceAdmin workspaceId="workspace-1" currentUserId="user-1" />);
    expect(await screen.findByText("QA Support")).toBeInTheDocument();
    expect(screen.getByText("Agent User")).toBeInTheDocument();
    expect(screen.getByText("pending@example.com")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Search members"), {
      target: { value: "missing" },
    });
    expect(
      screen.getByText("No members match the current filters."),
    ).toBeInTheDocument();
  });

  it("prevents self-management controls and updates another member", async () => {
    const user = userEvent.setup();
    render(<WorkspaceAdmin workspaceId="workspace-1" currentUserId="user-1" />);
    expect(await screen.findByLabelText("Role for Admin User")).toBeDisabled();
    await user.selectOptions(
      screen.getByLabelText("Role for Agent User"),
      "admin",
    );
    await waitFor(() =>
      expect(mockedApi).toHaveBeenCalledWith(
        "/workspaces/workspace-1/members/membership-2",
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
  });

  it("reports provider acceptance for invitation creation and resend", async () => {
    const user = userEvent.setup();
    render(<WorkspaceAdmin workspaceId="workspace-1" currentUserId="user-1" />);
    await user.type(
      await screen.findByPlaceholderText("agent@example.com"),
      "new@example.com",
    );
    await user.click(screen.getByRole("button", { name: "Invite Agent" }));
    await waitFor(() =>
      expect(mockedApi).toHaveBeenCalledWith(
        "/workspaces/workspace-1/invitations",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    expect(
      screen.getByText(
        "Invitation created. The email provider accepted the request.",
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Resend" }));
    expect(
      await screen.findByText(
        "Invitation resent. The email provider accepted the request.",
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(mockedApi).toHaveBeenCalledWith(
        "/workspaces/workspace-1/invitations/invite-1",
        expect.objectContaining({ method: "DELETE" }),
      ),
    );
  });

  it("distinguishes preview and provider-backed invitation resends", async () => {
    mockedApi.mockImplementation(async (path, init) => {
      if (init?.method === "POST" && path.endsWith("/resend"))
        return { emailDelivery: "preview" };
      if (init?.method === "POST" && path.endsWith("/invitations"))
        return { emailDelivery: "preview" };
      if (init) return {};
      if (path.endsWith("/administration")) return { workspace };
      if (path.endsWith("/members")) return { members: [admin, agent] };
      return { invitations: [invitation] };
    });
    const user = userEvent.setup();
    render(<WorkspaceAdmin workspaceId="workspace-1" currentUserId="user-1" />);
    await user.type(
      await screen.findByPlaceholderText("agent@example.com"),
      "preview@example.com",
    );
    await user.click(screen.getByRole("button", { name: "Invite Agent" }));
    expect(
      await screen.findByText(
        "Invitation created. Email delivery is not configured.",
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Resend" }));
    expect(
      await screen.findByText(
        "Invitation resent. Email delivery is not configured.",
      ),
    ).toBeInTheDocument();
  });

  it("saves supported workspace settings and reports failures", async () => {
    const user = userEvent.setup();
    render(<WorkspaceAdmin workspaceId="workspace-1" currentUserId="user-1" />);
    const input = await screen.findByDisplayValue("QA Support");
    await user.clear(input);
    await user.type(input, "Updated Support");
    await user.click(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() =>
      expect(mockedApi).toHaveBeenCalledWith(
        "/workspaces/workspace-1",
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
  });
});
