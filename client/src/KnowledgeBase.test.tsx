import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";
import {
  KnowledgeBase,
  KnowledgeBaseArticle,
  KnowledgeBaseBrowse,
} from "./KnowledgeBase";

vi.mock("./api", () => ({ api: vi.fn() }));
const mockedApi = vi.mocked(api);
const category = {
  _id: "507f1f77bcf86cd799439011",
  name: "Getting started",
  slug: "getting-started",
  description: "Set up your account.",
  isActive: true,
};
const article = {
  id: "507f1f77bcf86cd799439012",
  title: "Secure your account",
  slug: "secure-your-account",
  summary: "Learn how to protect your SupportDesk account.",
  content:
    "## Use a strong password\n\nNever share your password.\n\n[Safety guide](https://example.com)",
  status: "Published" as const,
  category,
  publishedAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-12T00:00:00.000Z",
};

beforeEach(() => {
  mockedApi.mockReset();
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

describe("Knowledge Base", () => {
  it("renders the customer landing with only returned published content", async () => {
    mockedApi
      .mockResolvedValueOnce({
        articles: [article],
        pagination: { page: 1, pages: 1, total: 1 },
      })
      .mockResolvedValueOnce({ categories: [category] });
    render(
      <MemoryRouter>
        <KnowledgeBase workspaceId="workspace-1" role="customer" />
      </MemoryRouter>,
    );
    expect(
      screen.getByRole("heading", { name: "How can we help?" }),
    ).toBeInTheDocument();
    expect(await screen.findByText(article.title)).toBeInTheDocument();
    expect(screen.getByText(category.description)).toBeInTheDocument();
  });

  it("uses server search and shows a clear empty result", async () => {
    mockedApi.mockResolvedValueOnce({ categories: [] }).mockResolvedValueOnce({
      articles: [],
      pagination: { page: 1, pages: 1, total: 0 },
    });
    render(
      <MemoryRouter
        initialEntries={[
          "/workspaces/workspace-1/knowledge-base?search=missing",
        ]}
      >
        <Routes>
          <Route
            path="/workspaces/:workspaceId/knowledge-base"
            element={<KnowledgeBaseBrowse />}
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText("No articles found")).toBeInTheDocument();
    expect(mockedApi).toHaveBeenCalledWith(
      expect.stringContaining("public/search?search=missing"),
    );
  });

  it("renders article content as React nodes without executing raw HTML", async () => {
    mockedApi.mockResolvedValue({
      article: {
        ...article,
        content: "<script>alert('x')</script>\n\n**Safe text**",
      },
      related: [],
    });
    render(
      <MemoryRouter
        initialEntries={[
          `/workspaces/workspace-1/knowledge-base/articles/${article.slug}`,
        ]}
      >
        <Routes>
          <Route
            path="/workspaces/:workspaceId/knowledge-base/articles/:slug"
            element={<KnowledgeBaseArticle />}
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(
      await screen.findByRole("heading", { name: article.title }),
    ).toBeInTheDocument();
    expect(document.querySelector("script")).not.toBeInTheDocument();
    expect(screen.getByText("<script>alert('x')</script>")).toBeInTheDocument();
    expect(screen.getByText("Safe text").tagName).toBe("STRONG");
  });

  it("lets an agent create a draft but does not expose publish controls", async () => {
    const user = userEvent.setup();
    mockedApi.mockImplementation(async (path, init) => {
      if (init?.method === "POST") return { article };
      if (path.includes("/articles?"))
        return { articles: [], pagination: { page: 1, pages: 1, total: 0 } };
      return { categories: [category] };
    });
    render(
      <MemoryRouter>
        <KnowledgeBase workspaceId="workspace-1" role="agent" />
      </MemoryRouter>,
    );
    await user.click(
      await screen.findByRole("button", { name: "New article" }),
    );
    await user.type(screen.getByLabelText("Title"), "Agent draft article");
    await user.type(
      screen.getByLabelText("Short description"),
      "A useful agent-authored summary.",
    );
    await user.selectOptions(screen.getByLabelText("Category"), category._id);
    await user.type(
      screen.getByLabelText("Article content"),
      "This is sufficiently long article content.",
    );
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() =>
      expect(mockedApi).toHaveBeenCalledWith(
        expect.stringMatching(/knowledge-base\/articles$/),
        expect.objectContaining({ method: "POST" }),
      ),
    );
    expect(
      screen.queryByRole("button", { name: "Publish" }),
    ).not.toBeInTheDocument();
  }, 10_000);

  it("protects duplicate submissions and reports backend failures", async () => {
    mockedApi.mockImplementation(async (path, init) => {
      if (init?.method === "POST")
        throw new Error("Raw HTML and unsafe links are not allowed.");
      if (path.includes("/articles?"))
        return { articles: [], pagination: { page: 1, pages: 1, total: 0 } };
      return { categories: [category] };
    });
    render(
      <MemoryRouter>
        <KnowledgeBase workspaceId="workspace-1" role="admin" />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "New article" }));
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Unsafe article" },
    });
    fireEvent.change(screen.getByLabelText("Short description"), {
      target: { value: "This is an unsafe article summary." },
    });
    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: category._id },
    });
    fireEvent.change(screen.getByLabelText("Article content"), {
      target: { value: "<script>This content is unsafe.</script>" },
    });
    const save = screen.getByRole("button", { name: "Save draft" });
    const form = save.closest("form");
    expect(form).not.toBeNull();
    fireEvent.submit(form!);
    fireEvent.submit(form!);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Raw HTML and unsafe links are not allowed.",
    );
    const posts = mockedApi.mock.calls.filter(
      ([, init]) => init?.method === "POST",
    );
    expect(posts).toHaveLength(1);
  });
});
