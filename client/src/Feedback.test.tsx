import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomerFeedback } from "./Feedback";

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));
vi.mock("./api", () => ({ api: apiMock }));
afterEach(() => {
  cleanup();
  apiMock.mockReset();
});

describe("CustomerFeedback", () => {
  it("requires a rating and submits the selected rating with an optional comment", async () => {
    const user = userEvent.setup();
    const submitted = vi.fn();
    apiMock.mockResolvedValue({
      feedback: {
        rating: 5,
        comment: "Helpful",
        createdAt: "2026-11-12T00:00:00.000Z",
      },
    });
    render(
      <CustomerFeedback
        workspaceId="workspace-1"
        ticketId="ticket-1"
        status="Resolved"
        feedback={null}
        onSubmitted={submitted}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Submit feedback" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Choose a rating");
    await user.click(screen.getByRole("button", { name: "5 star rating" }));
    await user.type(
      screen.getByPlaceholderText(
        "Tell us what went well or what could be better",
      ),
      "Helpful",
    );
    await user.click(screen.getByRole("button", { name: "Submit feedback" }));
    expect(apiMock).toHaveBeenCalledWith(
      "/workspaces/workspace-1/tickets/ticket-1/feedback",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ rating: 5, comment: "Helpful" }),
      }),
    );
    expect(submitted).toHaveBeenCalled();
  });
  it("shows immutable submitted feedback and hides ineligible forms", () => {
    const feedback = {
      rating: 4,
      comment: "Resolved",
      createdAt: "2026-11-12T00:00:00.000Z",
    };
    const { rerender } = render(
      <CustomerFeedback
        workspaceId="w"
        ticketId="t"
        status="Resolved"
        feedback={feedback}
        onSubmitted={vi.fn()}
      />,
    );
    expect(screen.getByText("Your feedback")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Submit feedback" }),
    ).not.toBeInTheDocument();
    rerender(
      <CustomerFeedback
        workspaceId="w"
        ticketId="t"
        status="Open"
        feedback={null}
        onSubmitted={vi.fn()}
      />,
    );
    expect(
      screen.queryByText("Rate your support experience"),
    ).not.toBeInTheDocument();
  });
});
