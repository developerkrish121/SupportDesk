import {
  Fragment,
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useState,
} from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { api } from "./api";

type Category = {
  _id: string;
  name: string;
  slug: string;
  description: string;
  isActive: boolean;
};
type Article = {
  id: string;
  title: string;
  slug: string;
  summary: string;
  content: string;
  status: string;
  category: Category;
  publishedAt?: string;
  updatedAt: string;
};

export function KnowledgeBase({
  workspaceId,
  role,
}: {
  workspaceId: string;
  role: "admin" | "agent" | "customer";
}) {
  return role === "customer" ? (
    <PublicKnowledgeBase workspaceId={workspaceId} />
  ) : (
    <KnowledgeBaseManager workspaceId={workspaceId} role={role} />
  );
}

function PublicKnowledgeBase({ workspaceId }: { workspaceId: string }) {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [articles, setArticles] = useState<Article[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    void Promise.all([
      api<{ articles: Article[] }>(
        `/workspaces/${workspaceId}/knowledge-base/public/articles?limit=6`,
      ),
      api<{ categories: Category[] }>(
        `/workspaces/${workspaceId}/knowledge-base/public/categories`,
      ),
    ])
      .then(([articleResult, categoryResult]) => {
        setArticles(articleResult.articles);
        setCategories(categoryResult.categories);
      })
      .catch((caught: Error) => setError(caught.message));
  }, [workspaceId]);
  return (
    <section className="mt-8 rounded-2xl border bg-white p-6 shadow-sm">
      <h2 className="text-2xl font-semibold">Knowledge Base</h2>
      <form
        className="mt-4 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          navigate(
            `/workspaces/${workspaceId}/knowledge-base?search=${encodeURIComponent(search)}`,
          );
        }}
      >
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          maxLength={100}
          className="w-full rounded-lg border px-3 py-2"
          placeholder="Search help articles"
        />
        <button className="rounded-lg bg-blue-700 px-4 text-white">
          Search
        </button>
      </form>
      {categories.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {categories.map((category) => (
            <Link
              className="rounded-full border px-3 py-1 text-sm"
              key={category._id}
              to={`/workspaces/${workspaceId}/knowledge-base?categoryId=${category._id}`}
            >
              {category.name}
            </Link>
          ))}
        </div>
      )}
      <h3 className="mt-6 font-semibold">Recently published</h3>
      {articles.length ? (
        <ArticleList workspaceId={workspaceId} articles={articles} />
      ) : (
        <p className="mt-2 text-sm text-slate-500">
          No published articles yet.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}

export function KnowledgeBaseBrowse() {
  const { workspaceId } = useParams();
  const [params, setParams] = useSearchParams();
  const [articles, setArticles] = useState<Article[]>([]);
  const [pages, setPages] = useState(1);
  const [error, setError] = useState("");
  const query = params.get("search") ?? "";
  const categoryId = params.get("categoryId") ?? "";
  const page = Number(params.get("page") ?? "1");
  useEffect(() => {
    const path = query
      ? `public/search?search=${encodeURIComponent(query)}&page=${page}`
      : `public/articles?page=${page}${categoryId ? `&categoryId=${categoryId}` : ""}`;
    void api<{ articles: Article[]; pagination: { pages: number } }>(
      `/workspaces/${workspaceId}/knowledge-base/${path}`,
    )
      .then((result) => {
        setArticles(result.articles);
        setPages(result.pagination.pages);
      })
      .catch((caught: Error) => setError(caught.message));
  }, [categoryId, page, query, workspaceId]);
  return (
    <KbPage>
      <Link className="text-blue-700" to={`/workspaces/${workspaceId}`}>
        ← Workspace
      </Link>
      <h1 className="mt-4 text-2xl font-semibold">
        {query ? `Search: ${query}` : "Knowledge Base"}
      </h1>
      {articles.length ? (
        <ArticleList workspaceId={workspaceId!} articles={articles} />
      ) : (
        <p className="mt-4 text-slate-500">No articles found.</p>
      )}
      {pages > 1 && (
        <div className="mt-5 flex items-center gap-3 text-sm">
          <button
            disabled={page <= 1}
            onClick={() =>
              setParams((current) => {
                current.set("page", String(page - 1));
                return current;
              })
            }
          >
            Previous
          </button>
          <span>
            Page {page} of {pages}
          </span>
          <button
            disabled={page >= pages}
            onClick={() =>
              setParams((current) => {
                current.set("page", String(page + 1));
                return current;
              })
            }
          >
            Next
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 text-red-700">
          {error}
        </p>
      )}
    </KbPage>
  );
}

export function KnowledgeBaseArticle() {
  const { workspaceId, slug } = useParams();
  const [article, setArticle] = useState<Article>();
  const [related, setRelated] = useState<Article[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    void api<{ article: Article; related: Article[] }>(
      `/workspaces/${workspaceId}/knowledge-base/public/articles/${slug}`,
    )
      .then((result) => {
        setArticle(result.article);
        setRelated(result.related);
      })
      .catch((caught: Error) => setError(caught.message));
  }, [slug, workspaceId]);
  return (
    <KbPage>
      <Link
        className="text-blue-700"
        to={`/workspaces/${workspaceId}/knowledge-base`}
      >
        Knowledge Base
      </Link>
      {article && (
        <article>
          <p className="mt-4 text-sm text-slate-500">{article.category.name}</p>
          <h1 className="text-3xl font-semibold">{article.title}</h1>
          <p className="mt-3 text-slate-600">{article.summary}</p>
          <div className="mt-6 space-y-3">
            <SafeContent content={article.content} />
          </div>
          <p className="mt-6 text-xs text-slate-500">
            Updated {new Date(article.updatedAt).toLocaleDateString()}
          </p>
          {related.length > 0 && (
            <>
              <h2 className="mt-8 font-semibold">Related articles</h2>
              <ArticleList workspaceId={workspaceId!} articles={related} />
            </>
          )}
        </article>
      )}
      {error && (
        <p role="alert" className="mt-4 text-red-700">
          {error}
        </p>
      )}
    </KbPage>
  );
}

function KnowledgeBaseManager({
  workspaceId,
  role,
}: {
  workspaceId: string;
  role: "admin" | "agent";
}) {
  const [articles, setArticles] = useState<Article[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [editing, setEditing] = useState<Article>();
  const [error, setError] = useState("");
  const load = useCallback(
    () =>
      Promise.all([
        api<{ articles: Article[] }>(
          `/workspaces/${workspaceId}/knowledge-base/articles`,
        ),
        api<{ categories: Category[] }>(
          `/workspaces/${workspaceId}/knowledge-base/categories`,
        ),
      ]).then(([a, c]) => {
        setArticles(a.articles);
        setCategories(c.categories);
      }),
    [workspaceId],
  );
  useEffect(() => {
    void load().catch((caught: Error) => setError(caught.message));
  }, [load]);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    try {
      await api(
        `/workspaces/${workspaceId}/knowledge-base/articles${editing ? `/${editing.id}` : ""}`,
        { method: editing ? "PATCH" : "POST", body: JSON.stringify(values) },
      );
      setEditing(undefined);
      event.currentTarget.reset();
      await load();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Unable to save article.",
      );
    }
  }
  async function action(id: string, value: string) {
    if (!window.confirm(`Confirm ${value}?`)) return;
    try {
      await api(
        `/workspaces/${workspaceId}/knowledge-base/articles/${id}/${value}`,
        { method: "POST", body: "{}" },
      );
      await load();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Unable to update article.",
      );
    }
  }
  return (
    <section className="mt-8 rounded-2xl border bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-semibold">Knowledge Base management</h2>
        <Link
          className="text-blue-700"
          to={`/workspaces/${workspaceId}/knowledge-base`}
        >
          Customer view
        </Link>
      </div>
      <form onSubmit={save} className="mt-5 space-y-3">
        <input
          name="title"
          required
          minLength={3}
          maxLength={160}
          defaultValue={editing?.title}
          key={`title-${editing?.id}`}
          className="w-full rounded-lg border px-3 py-2"
          placeholder="Article title"
        />
        <textarea
          name="summary"
          required
          minLength={10}
          maxLength={500}
          defaultValue={editing?.summary}
          key={`summary-${editing?.id}`}
          className="w-full rounded-lg border px-3 py-2"
          placeholder="Summary"
        />
        <select
          name="categoryId"
          required
          defaultValue={editing?.category._id}
          key={`category-${editing?.id}`}
          className="w-full rounded-lg border px-3 py-2"
        >
          <option value="">Choose category</option>
          {categories
            .filter((category) => category.isActive)
            .map((category) => (
              <option value={category._id} key={category._id}>
                {category.name}
              </option>
            ))}
        </select>
        <textarea
          name="content"
          required
          minLength={20}
          maxLength={50_000}
          rows={10}
          defaultValue={editing?.content}
          key={`content-${editing?.id}`}
          className="w-full rounded-lg border px-3 py-2 font-mono"
          placeholder="Use Markdown-style headings, lists, links, and emphasis. Raw HTML is not allowed."
        />
        <button className="rounded-lg bg-blue-700 px-4 py-2 text-white">
          {editing ? "Save changes" : "Create draft"}
        </button>
      </form>
      <ArticleList
        workspaceId={workspaceId}
        articles={articles}
        management={{ role, edit: setEditing, action }}
      />
      {role === "admin" && (
        <CategoryManager
          workspaceId={workspaceId}
          categories={categories}
          reload={load}
        />
      )}
      {error && (
        <p role="alert" className="mt-3 text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}

function CategoryManager({
  workspaceId,
  categories,
  reload,
}: {
  workspaceId: string;
  categories: Category[];
  reload: () => Promise<void>;
}) {
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    await api(`/workspaces/${workspaceId}/knowledge-base/categories`, {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
    });
    form.reset();
    await reload();
  }
  async function toggle(category: Category) {
    if (
      category.isActive &&
      !window.confirm("Deactivate this Knowledge Base category?")
    )
      return;
    await api(
      `/workspaces/${workspaceId}/knowledge-base/categories/${category._id}`,
      {
        method: "PATCH",
        body: JSON.stringify({ isActive: !category.isActive }),
      },
    );
    await reload();
  }
  async function edit(category: Category) {
    const name = window.prompt("Category name", category.name)?.trim();
    if (!name || name === category.name) return;
    await api(
      `/workspaces/${workspaceId}/knowledge-base/categories/${category._id}`,
      { method: "PATCH", body: JSON.stringify({ name }) },
    );
    await reload();
  }
  return (
    <div className="mt-8 border-t pt-5">
      <h3 className="font-semibold">Categories</h3>
      <form onSubmit={create} className="mt-3 flex gap-2">
        <input
          name="name"
          required
          minLength={2}
          className="rounded-lg border px-3 py-2"
          placeholder="Category name"
        />
        <input
          name="description"
          maxLength={300}
          className="w-full rounded-lg border px-3 py-2"
          placeholder="Description"
        />
        <button className="rounded-lg border px-3">Create</button>
      </form>
      <ul className="mt-3 text-sm">
        {categories.map((category) => (
          <li className="py-1" key={category._id}>
            {category.name} · {category.isActive ? "Active" : "Inactive"}
            <button
              type="button"
              className="ml-3 text-blue-700"
              onClick={() => void toggle(category)}
            >
              {category.isActive ? "Deactivate" : "Activate"}
            </button>
            <button
              type="button"
              className="ml-3 text-blue-700"
              onClick={() => void edit(category)}
            >
              Edit
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ArticleList({
  workspaceId,
  articles,
  management,
}: {
  workspaceId: string;
  articles: Article[];
  management?: {
    role: "admin" | "agent";
    edit: (article: Article) => void;
    action: (id: string, action: string) => void;
  };
}) {
  return (
    <ul className="mt-4 divide-y">
      {articles.map((article) => (
        <li className="py-3" key={article.id}>
          <Link
            className="font-medium text-blue-700"
            to={`/workspaces/${workspaceId}/knowledge-base/articles/${article.slug}`}
          >
            {article.title}
          </Link>
          <p className="text-sm text-slate-600">{article.summary}</p>
          {management && (
            <div className="mt-2 flex gap-2 text-sm">
              <button onClick={() => management.edit(article)}>Edit</button>
              {management.role === "admin" && article.status === "Draft" && (
                <button
                  onClick={() => void management.action(article.id, "publish")}
                >
                  Publish
                </button>
              )}
              {management.role === "admin" &&
                article.status === "Published" && (
                  <button
                    onClick={() =>
                      void management.action(article.id, "unpublish")
                    }
                  >
                    Unpublish
                  </button>
                )}
              {management.role === "admin" && article.status !== "Archived" && (
                <button
                  onClick={() => void management.action(article.id, "archive")}
                >
                  Archive
                </button>
              )}
              {management.role === "admin" && article.status === "Archived" && (
                <button
                  onClick={() => void management.action(article.id, "restore")}
                >
                  Restore
                </button>
              )}
              <span className="text-slate-500">{article.status}</span>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function SafeContent({ content }: { content: string }) {
  return (
    <>
      {content.split(/\n{2,}/).map((block, index) => {
        if (block.startsWith("### "))
          return (
            <h3 className="text-lg font-semibold" key={index}>
              {inline(block.slice(4))}
            </h3>
          );
        if (block.startsWith("## "))
          return (
            <h2 className="text-xl font-semibold" key={index}>
              {inline(block.slice(3))}
            </h2>
          );
        if (block.startsWith("# "))
          return (
            <h1 className="text-2xl font-semibold" key={index}>
              {inline(block.slice(2))}
            </h1>
          );
        const lines = block.split("\n");
        if (lines.every((line) => /^[-*] /.test(line)))
          return (
            <ul className="list-disc pl-6" key={index}>
              {lines.map((line) => (
                <li key={line}>{inline(line.slice(2))}</li>
              ))}
            </ul>
          );
        return (
          <p className="whitespace-pre-wrap" key={index}>
            {inline(block)}
          </p>
        );
      })}
    </>
  );
}
function inline(value: string): ReactNode {
  const token = /\[([^\]]+)]\((https?:\/\/[^\s)]+)\)|\*\*([^*]+)\*\*/g;
  const nodes: ReactNode[] = [];
  let last = 0;
  let match = token.exec(value);
  while (match) {
    nodes.push(value.slice(last, match.index));
    nodes.push(
      match[3] ? (
        <strong key={`bold-${match.index}`}>{match[3]}</strong>
      ) : (
        <a
          className="text-blue-700 underline"
          href={match[2]}
          rel="noreferrer"
          target="_blank"
          key={`${match.index}-${match[2]}`}
        >
          {match[1]}
        </a>
      ),
    );
    last = (match.index ?? 0) + match[0].length;
    match = token.exec(value);
  }
  nodes.push(value.slice(last));
  return <Fragment>{nodes}</Fragment>;
}
function KbPage({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 text-slate-900">
      <section className="mx-auto max-w-3xl rounded-2xl border bg-white p-7 shadow-sm">
        {children}
      </section>
    </main>
  );
}
