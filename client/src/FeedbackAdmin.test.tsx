import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";
import { FeedbackAdmin } from "./FeedbackAdmin";

vi.mock("./api", () => ({ api: vi.fn() }));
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
  Tooltip: () => null,
  XAxis: () => null,
  YAxis: () => null,
}));
const mockedApi = vi.mocked(api);
const analytics = {
  summary: { totalResponses: 1, averageRating: 4, positivePercentage: 100 },
  distribution: [1, 2, 3, 4, 5].map((rating) => ({
    rating,
    count: rating === 4 ? 1 : 0,
  })),
  trend: [{ bucket: "2026-11-14", count: 1, averageRating: 4 }],
};
const item = {
  id: "feedback",
  ticket: {
    _id: "ticket",
    ticketNumber: 42,
    subject: "Billing issue",
    status: "Resolved",
    categoryId: { _id: "category", name: "Billing" },
  },
  customer: { userId: { name: "Casey" } },
  rating: 4,
  comment: "Helpful support",
  createdAt: "2026-11-14T10:00:00.000Z",
};

describe("FeedbackAdmin", () => {
  beforeEach(() => {
    mockedApi.mockReset();
    mockedApi.mockImplementation(async (path) => {
      const value = String(path);
      if (value.includes("/analytics")) return analytics;
      if (value.endsWith("/categories"))
        return {
          categories: [{ id: "category", name: "Billing", isActive: true }],
        };
      return { feedback: [item], pagination: { page: 1, pages: 2, total: 11 } };
    });
  });

  it("renders persisted metrics, feedback details, ticket navigation, and pagination", async () => {
    render(
      <MemoryRouter>
        <FeedbackAdmin workspaceId="workspace" />
      </MemoryRouter>,
    );
    expect(screen.getByLabelText("Loading feedback")).toBeInTheDocument();
    expect(await screen.findByText("Helpful support")).toBeInTheDocument();
    expect(screen.getByText("4.0 / 5")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /#42 Billing issue/ }),
    ).toHaveAttribute("href", "/workspaces/workspace/tickets/ticket");
    expect(screen.getByText(/Page 1 of 2/)).toBeInTheDocument();
  });

  it("applies server-side search, rating, status, category, and page filters", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <FeedbackAdmin workspaceId="workspace" />
      </MemoryRouter>,
    );
    await screen.findByText("Helpful support");
    await user.type(screen.getByLabelText("Search"), "billing");
    await user.selectOptions(screen.getByLabelText("Rating"), "4");
    await user.selectOptions(
      screen.getByLabelText("Ticket status"),
      "Resolved",
    );
    await user.selectOptions(screen.getByLabelText("Category"), "category");
    await user.click(screen.getByRole("button", { name: "Apply filters" }));
    await waitFor(() =>
      expect(mockedApi).toHaveBeenCalledWith(
        expect.stringContaining("search=billing"),
      ),
    );
    expect(mockedApi).toHaveBeenCalledWith(expect.stringContaining("rating=4"));
    expect(mockedApi).toHaveBeenCalledWith(
      expect.stringContaining("status=Resolved"),
    );
    expect(mockedApi).toHaveBeenCalledWith(
      expect.stringContaining("category=category"),
    );
    await user.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() =>
      expect(mockedApi).toHaveBeenCalledWith(expect.stringContaining("page=2")),
    );
  });

  it("shows API failures without fabricated feedback", async () => {
    mockedApi.mockRejectedValue(new Error("Reporting unavailable"));
    render(
      <MemoryRouter>
        <FeedbackAdmin workspaceId="workspace" />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Reporting unavailable",
    );
    expect(screen.queryByText("Helpful support")).not.toBeInTheDocument();
  });
});
