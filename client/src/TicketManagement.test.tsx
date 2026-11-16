import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import {
  TicketCreateForm,
  type TicketFilters,
  type TicketListItem,
  TicketQueue,
  type TicketRole,
} from "./TicketManagement";

const category = { id: "category-1", name: "Billing", isActive: true };
const agent = {
  id: "agent-1",
  user: { name: "Ari Agent", email: "agent@example.com" },
  role: "agent" as const,
  status: "active",
};
const customer = {
  id: "customer-1",
  user: { name: "Casey Customer", email: "customer@example.com" },
  role: "customer" as const,
  status: "active",
};
const ticket: TicketListItem = {
  id: "ticket-1",
  ticketNumber: 1042,
  subject: "Invoice does not match plan",
  category,
  priority: "High",
  status: "In Progress",
  customer: { _id: customer.id, userId: customer.user },
  assignee: { _id: agent.id, userId: agent.user },
  createdAt: "2026-11-10T10:00:00.000Z",
  updatedAt: "2026-11-12T10:00:00.000Z",
  sla: {
    classification: "Tracked",
    firstResponse: { status: "Pending", warning: true },
  },
};
const filters: TicketFilters = {
  search: "",
  status: "",
  priority: "",
  category: "",
  assignee: "",
  sort: "newest",
};

function renderQueue(
  role: TicketRole,
  overrides: Partial<React.ComponentProps<typeof TicketQueue>> = {},
) {
  const props: React.ComponentProps<typeof TicketQueue> = {
    workspaceId: "workspace-1",
    role,
    tickets: [ticket],
    categories: [category],
    agents: [agent],
    filters,
    onFiltersChange: vi.fn(),
    onApply: vi.fn(),
    onClear: vi.fn(),
    loading: false,
    error: "",
    page: 1,
    pages: 2,
    total: 11,
    onPageChange: vi.fn(),
    ...overrides,
  };
  render(
    <MemoryRouter>
      <TicketQueue {...props} />
    </MemoryRouter>,
  );
  return props;
}

describe("TicketQueue", () => {
  it.each([
    ["admin", "All tickets"],
    ["agent", "Assigned tickets"],
    ["customer", "My tickets"],
  ] as const)("renders the %s queue", (role, heading) => {
    renderQueue(role);
    expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
    expect(
      screen.getAllByText("Invoice does not match plan").length,
    ).toBeGreaterThan(0);
  });

  it("shows Admin-only assignee and requester information", () => {
    renderQueue("admin");
    expect(screen.getByLabelText("Assignee")).toBeInTheDocument();
    expect(screen.getAllByText("Casey Customer").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Ari Agent").length).toBeGreaterThan(0);
  });

  it("does not expose assignee filtering or requester identity to customers", () => {
    renderQueue("customer");
    expect(screen.queryByLabelText("Assignee")).not.toBeInTheDocument();
    expect(screen.queryByText("Casey Customer")).not.toBeInTheDocument();
  });

  it("applies supported search and filter values", () => {
    const onFiltersChange = vi.fn();
    const onApply = vi.fn();
    renderQueue("admin", { onFiltersChange, onApply });
    fireEvent.change(screen.getByLabelText("Search tickets"), {
      target: { value: "invoice" },
    });
    expect(onFiltersChange).toHaveBeenCalledWith({
      ...filters,
      search: "invoice",
    });
    fireEvent.submit(
      screen.getByRole("button", { name: "Apply" }).closest("form")!,
    );
    expect(onApply).toHaveBeenCalledOnce();
  });

  it("handles empty, error, and loading states", () => {
    const { rerender } = render(
      <MemoryRouter>
        <TicketQueue
          {...renderProps("agent")}
          tickets={[]}
          error="Unable to load tickets."
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Unable to load tickets.",
    );
    expect(screen.getByText("No tickets yet")).toBeInTheDocument();
    rerender(
      <MemoryRouter>
        <TicketQueue {...renderProps("agent")} tickets={[]} loading />
      </MemoryRouter>,
    );
    expect(screen.getByLabelText("Loading tickets")).toBeInTheDocument();
  });

  it("changes pages and disables pagination boundaries", () => {
    const onPageChange = vi.fn();
    renderQueue("agent", { onPageChange });
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it("links ticket rows to the existing ticket-detail route", () => {
    renderQueue("agent");
    expect(
      screen.getAllByRole("link", { name: /Invoice does not match plan/ })[0],
    ).toHaveAttribute("href", "/workspaces/workspace-1/tickets/ticket-1");
  });
});

function renderProps(
  role: TicketRole,
): React.ComponentProps<typeof TicketQueue> {
  return {
    workspaceId: "workspace-1",
    role,
    tickets: [ticket],
    categories: [category],
    agents: [agent],
    filters,
    onFiltersChange: vi.fn(),
    onApply: vi.fn(),
    onClear: vi.fn(),
    loading: false,
    error: "",
    page: 1,
    pages: 1,
    total: 1,
    onPageChange: vi.fn(),
  };
}

describe("TicketCreateForm", () => {
  it("preserves Admin customer selection and creation fields", () => {
    render(
      <MemoryRouter>
        <TicketCreateForm
          workspaceId="workspace-1"
          role="admin"
          categories={[category]}
          customers={[customer]}
          submitting={false}
          message=""
          onSubmit={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.getByLabelText("Subject")).toBeRequired();
    expect(screen.getByLabelText("Description")).toBeRequired();
    expect(screen.getByLabelText("Category")).toBeRequired();
    expect(screen.getByLabelText("Customer")).toBeRequired();
  });

  it("prevents duplicate submission while a request is pending", () => {
    render(
      <MemoryRouter>
        <TicketCreateForm
          workspaceId="workspace-1"
          role="customer"
          categories={[category]}
          customers={[]}
          submitting
          message=""
          onSubmit={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole("button", { name: "Creating…" })).toBeDisabled();
    expect(screen.queryByLabelText("Customer")).not.toBeInTheDocument();
  });

  it("explains and disables Customer creation when no active categories exist", () => {
    render(
      <MemoryRouter>
        <TicketCreateForm
          workspaceId="workspace-1"
          role="customer"
          categories={[]}
          customers={[]}
          submitting={false}
          message=""
          onSubmit={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.getByLabelText("Category")).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent(
      "No active ticket categories are available",
    );
    expect(
      screen.getByRole("button", { name: "Create ticket" }),
    ).toBeDisabled();
  });
});
