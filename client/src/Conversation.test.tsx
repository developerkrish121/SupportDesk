import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Conversation, type ConversationMessage } from "./Conversation";

const mocks = vi.hoisted(() => ({
  api: vi.fn(),
  on: vi.fn(),
  off: vi.fn(),
  emit: vi.fn(),
}));
vi.mock("./api", () => ({
  api: mocks.api,
  apiUrl: (path: string) => `http://api.test${path}`,
}));
vi.mock("./realtime", () => ({
  realtime: () => ({
    connected: false,
    active: true,
    on: mocks.on,
    off: mocks.off,
    emit: mocks.emit,
  }),
}));

const publicMessage: ConversationMessage = {
  id: "message-1",
  author: { name: "Casey Customer" },
  authorRole: "customer",
  type: "PUBLIC_REPLY",
  body: "The issue still happens.\nSecond line.",
  createdAt: "2026-11-14T10:00:00.000Z",
  attachments: [
    {
      id: "attachment-1",
      filename: "details.txt",
      contentType: "text/plain",
      size: 128,
      createdAt: "2026-11-14T10:00:00.000Z",
    },
  ],
};
const internalNote: ConversationMessage = {
  id: "message-2",
  author: { name: "Ari Agent" },
  authorRole: "agent",
  type: "INTERNAL_NOTE",
  body: "Private diagnostic context.",
  createdAt: "2026-11-14T11:00:00.000Z",
  attachments: [],
};

function renderConversation(
  role: "admin" | "agent" | "customer" = "admin",
  status = "Open",
) {
  return render(
    <Conversation
      workspaceId="workspace-1"
      ticketId="ticket-1"
      role={role}
      status={status}
      onStatusChange={vi.fn()}
    />,
  );
}

beforeEach(() => {
  mocks.api.mockResolvedValue({
    messages: [publicMessage, internalNote],
    hasMore: false,
    nextCursor: null,
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Conversation", () => {
  it("renders ordered public replies, internal notes, and private download links", async () => {
    renderConversation();
    expect(
      await screen.findByText(/The issue still happens/),
    ).toBeInTheDocument();
    expect(screen.getByText("Private diagnostic context.")).toBeInTheDocument();
    expect(screen.getAllByText("Internal note").length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: /details.txt/ })).toHaveAttribute(
      "href",
      expect.stringContaining("/attachments/attachment-1"),
    );
    const customerAuthor = screen.getByText("Casey Customer");
    const agentAuthor = screen.getByText("Ari Agent");
    expect(
      customerAuthor.compareDocumentPosition(agentAuthor) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("does not offer internal-note controls to customers", async () => {
    mocks.api.mockResolvedValueOnce({
      messages: [publicMessage],
      hasMore: false,
      nextCursor: null,
    });
    renderConversation("customer");
    await screen.findByText(/The issue still happens/);
    expect(
      screen.queryByLabelText("Message visibility"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Add an internal note")).not.toBeInTheDocument();
  });

  it("submits a public reply and reports success", async () => {
    mocks.api
      .mockResolvedValueOnce({ messages: [], hasMore: false, nextCursor: null })
      .mockResolvedValueOnce({
        message: publicMessage,
        ticket: { status: "Open" },
      });
    renderConversation("customer");
    fireEvent.change(await screen.findByLabelText("Message"), {
      target: { value: "A valid reply" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send reply" }));
    expect(await screen.findByText("Reply sent.")).toBeInTheDocument();
    expect(mocks.api).toHaveBeenLastCalledWith(
      expect.stringContaining("/messages"),
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("submits an internal note for staff", async () => {
    mocks.api
      .mockResolvedValueOnce({ messages: [], hasMore: false, nextCursor: null })
      .mockResolvedValueOnce({
        message: internalNote,
        ticket: { status: "Open" },
      });
    renderConversation("agent");
    fireEvent.change(await screen.findByLabelText("Message visibility"), {
      target: { value: "INTERNAL_NOTE" },
    });
    fireEvent.change(screen.getByLabelText("Message"), {
      target: { value: "Private context" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add internal note" }));
    expect(await screen.findByText("Internal note added.")).toBeInTheDocument();
  });

  it("prevents repeated submission while the first request is pending", async () => {
    let resolveRequest!: (value: unknown) => void;
    mocks.api
      .mockResolvedValueOnce({ messages: [], hasMore: false, nextCursor: null })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveRequest = resolve;
          }),
      );
    renderConversation("customer");
    fireEvent.change(await screen.findByLabelText("Message"), {
      target: { value: "Only once" },
    });
    const button = screen.getByRole("button", { name: "Send reply" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(
      await screen.findByRole("button", { name: "Sending…" }),
    ).toBeDisabled();
    expect(mocks.api).toHaveBeenCalledTimes(2);
    resolveRequest({ message: publicMessage, ticket: { status: "Open" } });
  });

  it("surfaces failed submission without fake success", async () => {
    mocks.api
      .mockResolvedValueOnce({ messages: [], hasMore: false, nextCursor: null })
      .mockRejectedValueOnce(new Error("CSRF token is invalid."));
    renderConversation("customer");
    fireEvent.change(await screen.findByLabelText("Message"), {
      target: { value: "Reply" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send reply" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "CSRF token is invalid.",
    );
    expect(screen.queryByText("Reply sent.")).not.toBeInTheDocument();
  });

  it("rejects unsupported attachments before upload", async () => {
    renderConversation();
    const input = await screen.findByLabelText("Add attachments");
    fireEvent.change(input, {
      target: {
        files: [
          new File(["bad"], "script.exe", { type: "application/octet-stream" }),
        ],
      },
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Select up to five");
  });

  it("deduplicates realtime messages and removes listeners on unmount", async () => {
    mocks.api.mockResolvedValueOnce({
      messages: [publicMessage],
      hasMore: false,
      nextCursor: null,
    });
    const view = renderConversation();
    await screen.findByText(/The issue still happens/);
    const receive = mocks.on.mock.calls.find(
      ([event]) => event === "message:created",
    )?.[1];
    receive({ ticketId: "ticket-1", message: publicMessage });
    expect(screen.getAllByText(/The issue still happens/)).toHaveLength(1);
    view.unmount();
    expect(mocks.off).toHaveBeenCalledWith("message:created", receive);
    expect(mocks.emit).toHaveBeenCalledWith("ticket:unsubscribe", {
      ticketId: "ticket-1",
    });
  });
});
