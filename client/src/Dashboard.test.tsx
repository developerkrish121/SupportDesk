import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { Dashboard } from "./Dashboard";

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));
vi.mock("./api", () => ({ api: apiMock }));
vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  BarChart: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  LineChart: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  Bar: () => null,
  Line: () => null,
  CartesianGrid: () => null,
  Legend: () => null,
  Tooltip: () => null,
  XAxis: () => null,
  YAxis: () => null,
}));

const base = {
  summary: { ticketsCreated: 2, currentBacklog: 1 },
  distributions: {
    status: [{ key: "Open", count: 1 }],
    priority: [{ key: "High", count: 2 }],
    category: [{ name: "Billing", count: 2 }],
  },
  trends: {
    created: [{ bucket: "2026-11-10", count: 2 }],
    resolved: [{ bucket: "2026-11-10", count: 1 }],
  },
  sla: {
    trackedTickets: 1,
    untrackedTickets: 1,
    firstResponse: {
      met: 1,
      breached: 0,
      pending: 0,
      compliancePercentage: 100,
    },
    resolution: {
      met: 0,
      breached: 0,
      pending: 1,
      compliancePercentage: null,
    },
  },
  performance: {
    averageFirstResponseMs: 30 * 60_000,
    averageResolutionMs: 120 * 60_000,
    completedFirstResponses: 1,
    completedResolutions: 1,
  },
  csat: {
    totalResponses: 2,
    averageRating: 4.5,
    positivePercentage: 100,
  },
  recentTickets: [
    {
      id: "ticket-1",
      ticketNumber: 1,
      subject: "Billing issue",
      status: "Open",
      priority: "High",
    },
  ],
};

afterEach(() => {
  cleanup();
  apiMock.mockReset();
});

describe("Dashboard", () => {
  it("renders persisted Admin metrics and recent-ticket navigation", async () => {
    apiMock.mockResolvedValue(base);
    render(
      <MemoryRouter>
        <Dashboard workspaceId="workspace-1" role="admin" />
      </MemoryRouter>,
    );
    expect(screen.getByLabelText("Loading dashboard")).toBeInTheDocument();
    expect(await screen.findByText("Tickets created")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Billing issue/ })).toHaveAttribute(
      "href",
      "/workspaces/workspace-1/tickets/ticket-1",
    );
    expect(screen.getAllByText("100.0%").length).toBeGreaterThan(0);
    expect(screen.getByText("30m")).toBeInTheDocument();
    expect(screen.getByText("4.5 / 5")).toBeInTheDocument();
  });

  it("refreshes data after a preset change", async () => {
    apiMock.mockResolvedValue(base);
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Dashboard workspaceId="workspace-1" role="admin" />
      </MemoryRouter>,
    );
    await screen.findByText("Tickets created");
    await user.selectOptions(screen.getByLabelText("Date range"), "7d");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() =>
      expect(apiMock).toHaveBeenLastCalledWith(
        "/workspaces/workspace-1/dashboard/admin?range=7d",
      ),
    );
  });

  it("renders Agent scope labels and retries errors", async () => {
    apiMock
      .mockRejectedValueOnce(new Error("Dashboard unavailable"))
      .mockResolvedValueOnce({
        ...base,
        summary: { assignedTotal: 1, actionableTotal: 1 },
        distributions: {
          status: base.distributions.status,
          priority: base.distributions.priority,
        },
        trends: {
          created: base.trends.created,
          assignments: base.trends.created,
        },
        slaAttention: [],
      });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <Dashboard workspaceId="workspace-1" role="agent" />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText("Dashboard unavailable"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(
      await screen.findByText("Currently assigned SLA workload"),
    ).toBeInTheDocument();
    expect(screen.getByText("Assignment events received")).toBeInTheDocument();
  });
});
