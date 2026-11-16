import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";
import { SlaAdmin } from "./SlaAdmin";

vi.mock("./api", () => ({ api: vi.fn() }));
const mockedApi = vi.mocked(api);
const targets = Object.fromEntries(
  ["Low", "Medium", "High", "Urgent"].map((priority) => [
    priority,
    { firstResponseMinutes: 60, resolutionMinutes: 240 },
  ]),
);
const policy = {
  id: "policy",
  name: "Standard",
  version: 2,
  isActive: true,
  targets,
  updatedAt: "2026-11-14T00:00:00.000Z",
};
const report = {
  trackedTickets: 4,
  firstResponseMet: 3,
  firstResponseBreached: 1,
  resolutionMet: 2,
  resolutionBreached: 1,
  firstResponseCompliancePercentage: 75,
  resolutionCompliancePercentage: 66.7,
};

describe("SlaAdmin", () => {
  beforeEach(() => {
    mockedApi.mockReset();
    mockedApi.mockImplementation(async (path) =>
      String(path).endsWith("/report") ? { report } : { policies: [policy] },
    );
  });

  it("renders policy targets, reporting, search, and status filters", async () => {
    const user = userEvent.setup();
    render(<SlaAdmin workspaceId="workspace" />);
    expect(await screen.findByText("Standard")).toBeInTheDocument();
    expect(screen.getByText("75.0%")).toBeInTheDocument();
    expect(screen.getAllByText("Response 1h")).toHaveLength(4);
    await user.type(screen.getByLabelText("Search policies"), "missing");
    expect(screen.getByText("No SLA policies found")).toBeInTheDocument();
  });

  it("creates a new version and toggles active state", async () => {
    const user = userEvent.setup();
    render(<SlaAdmin workspaceId="workspace" />);
    await screen.findByText("Standard");
    await user.click(
      screen.getByRole("button", { name: "Edit as new version" }),
    );
    expect(screen.getByText("Create version 3")).toBeInTheDocument();
    mockedApi.mockResolvedValueOnce({ policy: { ...policy, version: 3 } });
    await user.click(
      screen.getByRole("button", { name: "Create new version" }),
    );
    await waitFor(() =>
      expect(mockedApi).toHaveBeenCalledWith(
        "/workspaces/workspace/sla-policies/policy",
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
    await user.click(screen.getByRole("button", { name: "Deactivate" }));
    await waitFor(() =>
      expect(mockedApi).toHaveBeenCalledWith(
        "/workspaces/workspace/sla-policies/policy",
        expect.objectContaining({ body: JSON.stringify({ isActive: false }) }),
      ),
    );
  });

  it("shows load failures", async () => {
    mockedApi.mockRejectedValue(new Error("Unable to reach SLA service."));
    render(<SlaAdmin workspaceId="workspace" />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to reach SLA service",
    );
  });
});
