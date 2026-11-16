import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { type DetailedTicket, TicketDetail } from "./TicketDetail";

const ticket: DetailedTicket = {
  id: "ticket-1",
  ticketNumber: 42,
  subject: "Cannot access the billing portal",
  description: "The billing portal returns an access error.",
  category: { id: "category-1", name: "Account access", isActive: true },
  priority: "High",
  status: "In Progress",
  customer: {
    _id: "customer-1",
    userId: { name: "Casey Customer", email: "customer@example.com" },
  },
  assignee: {
    _id: "agent-1",
    userId: { name: "Ari Agent", email: "agent@example.com" },
  },
  createdAt: "2026-11-14T10:00:00.000Z",
  updatedAt: "2026-11-14T11:00:00.000Z",
  sla: {
    classification: "Tracked",
    firstResponse: {
      targetMinutes: 120,
      status: "Pending",
      deadline: "2026-11-14T12:00:00.000Z",
      remainingMs: 3_600_000,
      warning: true,
    },
    resolution: {
      targetMinutes: 1440,
      status: "Pending",
      deadline: "2026-11-15T10:00:00.000Z",
      remainingMs: 86_400_000,
      warning: false,
    },
  },
};

function renderDetail(role: "admin" | "agent" | "customer") {
  render(
    <MemoryRouter>
      <TicketDetail
        workspaceId="workspace-1"
        role={role}
        ticket={ticket}
        activities={[
          {
            _id: "activity-1",
            type: "status_changed",
            fromValue: "Open",
            toValue: "In Progress",
            createdAt: "2026-11-14T11:00:00.000Z",
          },
        ]}
        controls={
          role === "customer" ? undefined : <button>Update priority</button>
        }
        conversation={<p>Conversation content</p>}
      />
    </MemoryRouter>,
  );
}

describe("TicketDetail", () => {
  it("renders the complete ticket header, metadata, SLA, activity, and queue navigation", () => {
    renderDetail("admin");
    expect(
      screen.getByRole("heading", { name: ticket.subject }),
    ).toBeInTheDocument();
    expect(screen.getByText("Ticket #42")).toBeInTheDocument();
    expect(screen.getByText("Casey Customer")).toBeInTheDocument();
    expect(screen.getByText("Ari Agent")).toBeInTheDocument();
    expect(screen.getByText("At risk", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("status changed")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Back to tickets/ }),
    ).toHaveAttribute("href", "/workspaces/workspace-1#tickets");
  });

  it("hides staff-only SLA, assignee, and controls from customers", () => {
    renderDetail("customer");
    expect(screen.queryByText("SLA summary")).not.toBeInTheDocument();
    expect(screen.queryByText("Ari Agent")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Update priority" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Conversation content")).toBeInTheDocument();
  });
});
