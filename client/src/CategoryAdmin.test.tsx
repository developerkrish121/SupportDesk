import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";
import { CategoryAdmin } from "./CategoryAdmin";

vi.mock("./api", () => ({ api: vi.fn() }));
const mockedApi = vi.mocked(api);
const categories = [
  { id: "one", name: "Billing", isActive: true, ticketCount: 3 },
  { id: "two", name: "Legacy", isActive: false, ticketCount: 1 },
];

describe("CategoryAdmin", () => {
  beforeEach(() => mockedApi.mockReset());

  it("lists counts and filters categories by search and status", async () => {
    const user = userEvent.setup();
    render(
      <CategoryAdmin
        categories={categories}
        onChanged={vi.fn()}
        workspaceId="workspace"
      />,
    );
    expect(screen.getByText("3 tickets")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Search categories"), "legacy");
    expect(screen.queryByText("Billing")).not.toBeInTheDocument();
    expect(screen.getByText("Legacy")).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Search categories"));
    await user.selectOptions(screen.getByLabelText("Status"), "active");
    expect(screen.queryByText("Legacy")).not.toBeInTheDocument();
  });

  it("creates, edits, and deactivates categories through the API", async () => {
    const user = userEvent.setup();
    const changed = vi.fn();
    mockedApi.mockResolvedValue({});
    render(
      <CategoryAdmin
        categories={categories}
        onChanged={changed}
        workspaceId="workspace"
      />,
    );
    await user.type(screen.getByPlaceholderText("e.g. Billing"), "Technical");
    await user.click(screen.getByRole("button", { name: "Add" }));
    expect(mockedApi).toHaveBeenCalledWith(
      "/workspaces/workspace/categories",
      expect.objectContaining({ method: "POST" }),
    );
    await user.click(screen.getAllByRole("button", { name: "Edit" })[0]!);
    const edit = screen.getByLabelText("Category name");
    await user.clear(edit);
    await user.type(edit, "Payments");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(mockedApi).toHaveBeenCalledWith(
      "/workspaces/workspace/categories/one",
      expect.objectContaining({ method: "PATCH" }),
    );
    await user.click(screen.getByRole("button", { name: "Deactivate" }));
    expect(changed).toHaveBeenCalledTimes(3);
  });
});
