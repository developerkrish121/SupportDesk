import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";
import { Notifications } from "./Notifications";

const socket = { on: vi.fn(), off: vi.fn() };
vi.mock("./api", () => ({ api: vi.fn() }));
vi.mock("./realtime", () => ({ realtime: () => socket }));
const mockedApi = vi.mocked(api);
const item = {
  _id: "notification-1",
  workspaceId: "workspace-1",
  ticketId: "ticket-1",
  type: "PUBLIC_REPLY",
  isRead: false,
  createdAt: new Date().toISOString(),
};
const result = {
  notifications: [item],
  unread: 1,
  pagination: { page: 1, pages: 1, total: 1 },
};

beforeEach(() => {
  mockedApi.mockReset();
  socket.on.mockReset();
  socket.off.mockReset();
});

describe("Notifications", () => {
  it("renders unread history with timestamps and ticket navigation", async () => {
    mockedApi.mockResolvedValue(result);
    render(
      <MemoryRouter>
        <Notifications />
      </MemoryRouter>,
    );
    expect(await screen.findByText("New public reply")).toBeInTheDocument();
    expect(screen.getByText("1 unread")).toBeInTheDocument();
    expect(screen.getByRole("time")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open ticket/ })).toHaveAttribute(
      "href",
      "/workspaces/workspace-1/tickets/ticket-1",
    );
  });

  it("marks one notification read and unread through persisted APIs", async () => {
    const user = userEvent.setup();
    mockedApi.mockResolvedValueOnce(result).mockResolvedValue({});
    render(
      <MemoryRouter>
        <Notifications />
      </MemoryRouter>,
    );
    await user.click(await screen.findByRole("button", { name: "Mark read" }));
    expect(mockedApi).toHaveBeenCalledWith(
      "/notifications/notification-1/read",
      expect.objectContaining({ method: "PATCH" }),
    );
    await user.click(screen.getByRole("button", { name: "Mark unread" }));
    expect(mockedApi).toHaveBeenCalledWith(
      "/notifications/notification-1/unread",
      expect.objectContaining({ method: "PATCH" }),
    );
  });

  it("marks all notifications read", async () => {
    const user = userEvent.setup();
    mockedApi.mockResolvedValueOnce(result).mockResolvedValue({ updated: 1 });
    render(
      <MemoryRouter>
        <Notifications />
      </MemoryRouter>,
    );
    await user.click(
      await screen.findByRole("button", { name: "Mark all as read" }),
    );
    expect(mockedApi).toHaveBeenCalledWith(
      "/notifications/read-all",
      expect.objectContaining({ method: "PATCH" }),
    );
    expect(screen.queryByText("1 unread")).not.toBeInTheDocument();
  });

  it("refreshes on realtime events without retaining duplicate items", async () => {
    mockedApi.mockResolvedValue(result);
    const { unmount } = render(
      <MemoryRouter>
        <Notifications />
      </MemoryRouter>,
    );
    await screen.findByText("New public reply");
    const handler = socket.on.mock.calls.find(
      ([event]) => event === "notification:updated",
    )?.[1] as () => void;
    handler();
    await waitFor(() => expect(mockedApi).toHaveBeenCalledTimes(2));
    expect(screen.getAllByText("New public reply")).toHaveLength(1);
    unmount();
    expect(socket.off).toHaveBeenCalledWith("notification:updated", handler);
  });

  it("shows empty and failure states", async () => {
    mockedApi.mockRejectedValueOnce(new Error("Notifications unavailable"));
    const { unmount } = render(
      <MemoryRouter>
        <Notifications />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Notifications unavailable",
    );
    unmount();
    mockedApi.mockResolvedValueOnce({
      notifications: [],
      unread: 0,
      pagination: { page: 1, pages: 0, total: 0 },
    });
    render(
      <MemoryRouter>
        <Notifications />
      </MemoryRouter>,
    );
    expect(await screen.findByText("You’re all caught up")).toBeInTheDocument();
  });
});
