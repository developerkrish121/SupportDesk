import {
  Fragment,
  type ButtonHTMLAttributes,
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { api } from "./api";
import { Badge } from "./ui";

type Role = "admin" | "agent" | "customer";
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
  status: "Draft" | "Published" | "Archived";
  category: Category;
  publishedAt?: string;
  createdAt?: string;
  updatedAt: string;
};
type ArticleResult = {
  articles: Article[];
  pagination: { page: number; pages: number; total: number };
};
const emptyForm = { title: "", summary: "", categoryId: "", content: "" };

export function KnowledgeBase({
  workspaceId,
  role,
}: {
  workspaceId: string;
  role: Role;
}) {
  return role === "customer" ? (
    <PublicHome workspaceId={workspaceId} />
  ) : (
    <Manager workspaceId={workspaceId} role={role} />
  );
}

function PublicHome({ workspaceId }: { workspaceId: string }) {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [articles, setArticles] = useState<Article[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void Promise.all([
      api<ArticleResult>(
        `/workspaces/${workspaceId}/knowledge-base/public/articles?limit=6`,
      ),
      api<{ categories: Category[] }>(
        `/workspaces/${workspaceId}/knowledge-base/public/categories`,
      ),
    ])
      .then(([a, c]) => {
        if (active) {
          setArticles(a.articles);
          setCategories(c.categories);
        }
      })
      .catch((caught: Error) => active && setError(caught.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [workspaceId]);
  function submit(event: FormEvent) {
    event.preventDefault();
    const value = search.trim();
    navigate(
      `/workspaces/${workspaceId}/knowledge-base${value ? `?search=${encodeURIComponent(value)}` : ""}`,
    );
  }
  return (
    <section
      id="knowledge-base"
      className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
    >
      <div className="bg-slate-950 px-5 py-10 text-white sm:px-8">
        <p className="text-xs font-semibold uppercase tracking-[.18em] text-indigo-300">
          Help center
        </p>
        <h2 className="mt-2 text-3xl font-bold tracking-tight">
          How can we help?
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">
          Find clear answers, setup guides, and troubleshooting steps from your
          support team.
        </p>
        <form
          onSubmit={submit}
          role="search"
          className="mt-6 flex max-w-2xl flex-col gap-2 sm:flex-row"
        >
          <label className="sr-only" htmlFor="kb-home-search">
            Search help articles
          </label>
          <input
            id="kb-home-search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            maxLength={100}
            className="ui-focus min-h-11 flex-1 rounded-xl border border-white/20 bg-white px-4 text-sm text-slate-950"
            placeholder="Search by topic or question"
          />
          <button className="ui-focus min-h-11 rounded-xl bg-indigo-500 px-5 text-sm font-semibold hover:bg-indigo-400">
            Search articles
          </button>
        </form>
      </div>
      <div className="p-5 sm:p-8">
        {error && <ErrorNotice message={error} />}
        <Heading
          title="Browse by category"
          subtitle="Explore documentation organized by topic."
        />
        {loading ? (
          <Skeleton />
        ) : categories.length ? (
          <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {categories.map((category) => (
              <Link
                className="ui-focus group rounded-xl border border-slate-200 p-4 hover:border-indigo-300 hover:bg-indigo-50/40"
                key={category._id}
                to={`/workspaces/${workspaceId}/knowledge-base?categoryId=${category._id}`}
              >
                <div className="flex justify-between gap-3">
                  <div>
                    <h4 className="font-semibold text-slate-900 group-hover:text-indigo-700">
                      {category.name}
                    </h4>
                    <p className="mt-1 line-clamp-2 text-sm leading-5 text-slate-500">
                      {category.description ||
                        "Browse helpful articles in this category."}
                    </p>
                  </div>
                  <span aria-hidden="true">→</span>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <Empty
            title="No categories yet"
            description="Published help content will appear here when available."
          />
        )}
        <div className="mt-9">
          <Heading
            title="Recently updated"
            subtitle="The latest guidance from your support team."
          />
        </div>
        {loading ? (
          <Skeleton />
        ) : articles.length ? (
          <ArticleGrid workspaceId={workspaceId} articles={articles} />
        ) : (
          <Empty
            title="No published articles"
            description="Your support team has not published any help articles yet."
          />
        )}
      </div>
    </section>
  );
}

export function KnowledgeBaseBrowse() {
  const { workspaceId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const query = params.get("search") ?? "";
  const categoryId = params.get("categoryId") ?? "";
  const page = Math.max(1, Number(params.get("page")) || 1);
  const [draft, setDraft] = useState(query);
  const [articles, setArticles] = useState<Article[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const request = useRef(0);
  useEffect(() => {
    void api<{ categories: Category[] }>(
      `/workspaces/${workspaceId}/knowledge-base/public/categories`,
    )
      .then((result) => setCategories(result.categories))
      .catch(() => undefined);
  }, [workspaceId]);
  useEffect(() => {
    const id = ++request.current;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");
      const path = query
        ? `public/search?search=${encodeURIComponent(query)}&page=${page}`
        : `public/articles?page=${page}${categoryId ? `&categoryId=${categoryId}` : ""}`;
      void api<ArticleResult>(
        `/workspaces/${workspaceId}/knowledge-base/${path}`,
      )
        .then((result) => {
          if (id === request.current) {
            setArticles(result.articles);
            setPagination(result.pagination);
          }
        })
        .catch(
          (caught: Error) => id === request.current && setError(caught.message),
        )
        .finally(() => id === request.current && setLoading(false));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [categoryId, page, query, workspaceId]);
  function search(event: FormEvent) {
    event.preventDefault();
    const next = new URLSearchParams();
    if (draft.trim()) next.set("search", draft.trim());
    setParams(next);
  }
  function setPage(value: number) {
    const next = new URLSearchParams(params);
    next.set("page", String(value));
    setParams(next);
  }
  const activeCategory = categories.find(
    (category) => category._id === categoryId,
  );
  return (
    <Page>
      <Breadcrumb workspaceId={workspaceId} />
      <header className="mt-6">
        <p className="eyebrow">Help center</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight">
          Knowledge Base
        </h1>
        <p className="mt-2 text-slate-600">
          Search practical guidance from your support team.
        </p>
      </header>
      <form
        onSubmit={search}
        role="search"
        className="mt-6 flex flex-col gap-2 sm:flex-row"
      >
        <label className="sr-only" htmlFor="kb-search">
          Search articles
        </label>
        <input
          id="kb-search"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={100}
          className="ui-focus min-h-11 flex-1 rounded-xl border border-slate-300 px-4 text-sm"
          placeholder="Search titles, summaries, and content"
        />
        <button className="ui-focus min-h-11 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white">
          Search
        </button>
      </form>
      <nav
        aria-label="Article categories"
        className="mt-5 flex gap-2 overflow-x-auto pb-2"
      >
        <Pill
          active={!categoryId && !query}
          to={`/workspaces/${workspaceId}/knowledge-base`}
        >
          All
        </Pill>
        {categories.map((category) => (
          <Pill
            active={categoryId === category._id}
            key={category._id}
            to={`/workspaces/${workspaceId}/knowledge-base?categoryId=${category._id}`}
          >
            {category.name}
          </Pill>
        ))}
      </nav>
      <div className="mt-7 flex justify-between gap-4">
        <h2 className="text-lg font-semibold">
          {query
            ? `Results for “${query}”`
            : (activeCategory?.name ?? "All articles")}
        </h2>
        {!loading && (
          <span className="text-sm text-slate-500">
            {pagination.total} {pagination.total === 1 ? "article" : "articles"}
          </span>
        )}
      </div>
      {error ? (
        <ErrorNotice message={error} />
      ) : loading ? (
        <Skeleton />
      ) : articles.length ? (
        <ArticleGrid workspaceId={workspaceId} articles={articles} />
      ) : (
        <Empty
          title="No articles found"
          description={
            query
              ? "Try a different search or browse all categories."
              : "There are no published articles here."
          }
        />
      )}
      {pagination.pages > 1 && (
        <nav
          aria-label="Article pagination"
          className="mt-7 flex items-center justify-between border-t pt-5"
        >
          <button
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
            className="ui-focus rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-40"
          >
            Previous
          </button>
          <span className="text-sm text-slate-500">
            Page {page} of {pagination.pages}
          </span>
          <button
            disabled={page >= pagination.pages}
            onClick={() => setPage(page + 1)}
            className="ui-focus rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-40"
          >
            Next
          </button>
        </nav>
      )}
    </Page>
  );
}

export function KnowledgeBaseArticle() {
  const { workspaceId = "", slug = "" } = useParams();
  const [article, setArticle] = useState<Article>();
  const [related, setRelated] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void api<{ article: Article; related: Article[] }>(
      `/workspaces/${workspaceId}/knowledge-base/public/articles/${slug}`,
    )
      .then((result) => {
        if (active) {
          setArticle(result.article);
          setRelated(result.related);
        }
      })
      .catch((caught: Error) => active && setError(caught.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [slug, workspaceId]);
  return (
    <Page narrow>
      <Breadcrumb workspaceId={workspaceId} current={article?.title} />
      {error ? (
        <ErrorNotice message={error} />
      ) : loading ? (
        <Skeleton />
      ) : (
        article && (
          <article className="mt-8">
            <Badge tone="primary">{article.category.name}</Badge>
            <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
              {article.title}
            </h1>
            <p className="mt-4 text-lg leading-8 text-slate-600">
              {article.summary}
            </p>
            <div className="mt-5 flex flex-wrap gap-5 border-y py-4 text-xs text-slate-500">
              {article.publishedAt && (
                <span>Published {date(article.publishedAt)}</span>
              )}
              <span>Updated {date(article.updatedAt)}</span>
            </div>
            <div className="kb-content mt-8 space-y-5 text-slate-700">
              <SafeContent content={article.content} />
            </div>
            {related.length > 0 && (
              <aside className="mt-12 border-t pt-8">
                <h2 className="text-lg font-semibold">Related articles</h2>
                <ArticleGrid workspaceId={workspaceId} articles={related} />
              </aside>
            )}
          </article>
        )
      )}
    </Page>
  );
}

function Manager({
  workspaceId,
  role,
}: {
  workspaceId: string;
  role: "admin" | "agent";
}) {
  const [articles, setArticles] = useState<Article[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [editing, setEditing] = useState<Article | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [preview, setPreview] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    const query = new URLSearchParams({ limit: "50" });
    if (search.trim()) query.set("search", search.trim());
    if (status) query.set("status", status);
    const [a, c] = await Promise.all([
      api<ArticleResult>(
        `/workspaces/${workspaceId}/knowledge-base/articles?${query}`,
      ),
      api<{ categories: Category[] }>(
        `/workspaces/${workspaceId}/knowledge-base/categories`,
      ),
    ]);
    setArticles(a.articles);
    setCategories(c.categories);
    setLoading(false);
  }, [search, status, workspaceId]);
  useEffect(() => {
    const timer = window.setTimeout(
      () =>
        void load().catch((caught: Error) => {
          setError(caught.message);
          setLoading(false);
        }),
      200,
    );
    return () => clearTimeout(timer);
  }, [load]);
  function open(article?: Article) {
    setEditing(article ?? null);
    setEditorOpen(true);
    setPreview(false);
    setForm(
      article
        ? {
            title: article.title,
            summary: article.summary,
            categoryId: article.category._id,
            content: article.content,
          }
        : emptyForm,
    );
    setError("");
  }
  function close() {
    setEditorOpen(false);
    setEditing(null);
    setPreview(false);
    setForm(emptyForm);
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    setSuccess("");
    try {
      await api(
        `/workspaces/${workspaceId}/knowledge-base/articles${editing ? `/${editing.id}` : ""}`,
        { method: editing ? "PATCH" : "POST", body: JSON.stringify(form) },
      );
      setSuccess(editing ? "Article changes saved." : "Draft article created.");
      close();
      await load();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Unable to save article.",
      );
    } finally {
      setPending(false);
    }
  }
  async function action(article: Article, value: string) {
    if (
      pending ||
      !window.confirm(
        `${value.charAt(0).toUpperCase()}${value.slice(1)} “${article.title}”?`,
      )
    )
      return;
    setPending(true);
    setError("");
    setSuccess("");
    try {
      await api(
        `/workspaces/${workspaceId}/knowledge-base/articles/${article.id}/${value}`,
        { method: "POST", body: "{}" },
      );
      setSuccess(`Article updated successfully.`);
      await load();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Unable to update article.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <section
      id="knowledge-base"
      className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"
    >
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <p className="eyebrow">Content workspace</p>
          <h2 className="mt-1 text-2xl font-bold">Knowledge Base</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
            Create accurate help content, organize it by category, and control
            what customers can see.
          </p>
        </div>
        <button
          onClick={() => open()}
          className="ui-focus min-h-10 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white"
        >
          New article
        </button>
      </div>
      {success && (
        <p
          role="status"
          className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          {success}
        </p>
      )}
      {error && <ErrorNotice message={error} />}
      {editorOpen && (
        <Editor
          form={form}
          setForm={setForm}
          categories={categories}
          editing={editing}
          preview={preview}
          setPreview={setPreview}
          pending={pending}
          save={save}
          close={close}
        />
      )}
      <div className="mt-7 flex flex-col gap-3 sm:flex-row">
        <input
          aria-label="Search managed articles"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="ui-focus min-h-10 flex-1 rounded-lg border px-3 text-sm"
          placeholder="Search articles"
        />
        <select
          aria-label="Filter by status"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="ui-focus min-h-10 rounded-lg border px-3 text-sm"
        >
          <option value="">All statuses</option>
          <option>Draft</option>
          <option>Published</option>
          <option>Archived</option>
        </select>
      </div>
      {loading ? (
        <Skeleton />
      ) : articles.length ? (
        <ul className="mt-5 divide-y overflow-hidden rounded-xl border">
          {articles.map((article) => (
            <li className="p-4 sm:p-5" key={article.id}>
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                <div className="min-w-0">
                  <div className="flex flex-wrap gap-2">
                    <h3 className="font-semibold">{article.title}</h3>
                    <Badge
                      tone={
                        article.status === "Published"
                          ? "success"
                          : article.status === "Draft"
                            ? "warning"
                            : "neutral"
                      }
                    >
                      {article.status}
                    </Badge>
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-slate-500">
                    {article.summary}
                  </p>
                  <p className="mt-2 text-xs text-slate-400">
                    {article.category?.name ?? "Unavailable category"} · Updated{" "}
                    {date(article.updatedAt)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Small onClick={() => open(article)}>Edit</Small>
                  {article.status === "Published" && (
                    <Link
                      className="ui-focus inline-flex min-h-9 items-center rounded-lg border px-3 text-sm font-semibold"
                      to={`/workspaces/${workspaceId}/knowledge-base/articles/${article.slug}`}
                    >
                      View
                    </Link>
                  )}
                  {role === "admin" && article.status === "Draft" && (
                    <Primary
                      disabled={pending}
                      onClick={() => void action(article, "publish")}
                    >
                      Publish
                    </Primary>
                  )}
                  {role === "admin" && article.status === "Published" && (
                    <Small
                      disabled={pending}
                      onClick={() => void action(article, "unpublish")}
                    >
                      Unpublish
                    </Small>
                  )}
                  {role === "admin" && article.status !== "Archived" && (
                    <button
                      disabled={pending}
                      onClick={() => void action(article, "archive")}
                      className="ui-focus px-2 text-sm font-semibold text-slate-500"
                    >
                      Archive
                    </button>
                  )}
                  {role === "admin" && article.status === "Archived" && (
                    <Primary
                      disabled={pending}
                      onClick={() => void action(article, "restore")}
                    >
                      Restore
                    </Primary>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <Empty
          title="No articles found"
          description={
            search || status
              ? "Change the filters to see more articles."
              : "Create your first draft to begin."
          }
        />
      )}
      {role === "admin" && (
        <Categories
          workspaceId={workspaceId}
          categories={categories}
          reload={load}
        />
      )}
    </section>
  );
}

function Editor({
  form,
  setForm,
  categories,
  editing,
  preview,
  setPreview,
  pending,
  save,
  close,
}: {
  form: typeof emptyForm;
  setForm: (form: typeof emptyForm) => void;
  categories: Category[];
  editing: Article | null;
  preview: boolean;
  setPreview: (value: boolean) => void;
  pending: boolean;
  save: (event: FormEvent) => void;
  close: () => void;
}) {
  const update = (key: keyof typeof form, value: string) =>
    setForm({ ...form, [key]: value });
  return (
    <div className="mt-6 rounded-xl border border-indigo-200 bg-indigo-50/30 p-4 sm:p-6">
      <div className="flex justify-between gap-3">
        <div>
          <h3 className="font-semibold">
            {editing ? "Edit article" : "Create draft"}
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Raw HTML is rejected. Use headings, lists, emphasis, code, and HTTPS
            links.
          </p>
        </div>
        <button
          onClick={close}
          className="ui-focus text-sm font-semibold text-slate-600"
        >
          Close
        </button>
      </div>
      {preview ? (
        <div className="mt-5 rounded-xl border bg-white p-5">
          <Badge tone="warning">Preview</Badge>
          <h2 className="mt-3 text-2xl font-bold">
            {form.title || "Untitled article"}
          </h2>
          <p className="mt-2 text-slate-500">
            {form.summary || "No summary provided."}
          </p>
          <div className="kb-content mt-6 space-y-5">
            <SafeContent content={form.content || "Nothing to preview yet."} />
          </div>
        </div>
      ) : (
        <form onSubmit={save} className="mt-5 grid gap-4">
          <Field label="Title">
            <input
              required
              minLength={3}
              maxLength={160}
              value={form.title}
              onChange={(event) => update("title", event.target.value)}
              className="ui-focus min-h-10 rounded-lg border px-3 text-sm"
            />
          </Field>
          <Field label="Short description">
            <textarea
              required
              minLength={10}
              maxLength={500}
              rows={2}
              value={form.summary}
              onChange={(event) => update("summary", event.target.value)}
              className="ui-focus rounded-lg border px-3 py-2 text-sm"
            />
          </Field>
          <Field label="Category">
            <select
              required
              value={form.categoryId}
              onChange={(event) => update("categoryId", event.target.value)}
              className="ui-focus min-h-10 rounded-lg border px-3 text-sm"
            >
              <option value="">Choose an active category</option>
              {categories
                .filter(
                  (category) =>
                    category.isActive || category._id === editing?.category._id,
                )
                .map((category) => (
                  <option key={category._id} value={category._id}>
                    {category.name}
                    {category.isActive ? "" : " (inactive)"}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Article content">
            <textarea
              required
              minLength={20}
              maxLength={50_000}
              rows={12}
              value={form.content}
              onChange={(event) => update("content", event.target.value)}
              className="ui-focus rounded-lg border px-3 py-2 font-mono text-sm leading-6"
            />
          </Field>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Small type="button" onClick={close}>
              Cancel
            </Small>
            <Primary disabled={pending}>
              {pending ? "Saving…" : editing ? "Save changes" : "Save draft"}
            </Primary>
          </div>
        </form>
      )}
      <button
        type="button"
        onClick={() => setPreview(!preview)}
        className="ui-focus mt-4 text-sm font-semibold text-indigo-700"
      >
        {preview ? "Back to editor" : "Preview article"}
      </button>
    </div>
  );
}

function Categories({
  workspaceId,
  categories,
  reload,
}: {
  workspaceId: string;
  categories: Category[];
  reload: () => Promise<void>;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    setPending(true);
    try {
      await api(`/workspaces/${workspaceId}/knowledge-base/categories`, {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      form.reset();
      await reload();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Unable to create category.",
      );
    } finally {
      setPending(false);
    }
  }
  async function update(category: Category, values: object) {
    if (pending) return;
    setPending(true);
    try {
      await api(
        `/workspaces/${workspaceId}/knowledge-base/categories/${category._id}`,
        { method: "PATCH", body: JSON.stringify(values) },
      );
      await reload();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Unable to update category.",
      );
    } finally {
      setPending(false);
    }
  }
  function rename(category: Category) {
    const name = window.prompt("Category name", category.name)?.trim();
    if (name && name !== category.name) void update(category, { name });
  }
  return (
    <section className="mt-9 border-t pt-7">
      <Heading
        title="Categories"
        subtitle="Organize help content without changing ticket categories."
      />
      {error && <ErrorNotice message={error} />}
      <form
        onSubmit={create}
        className="mt-4 grid gap-2 md:grid-cols-[.7fr_1fr_auto]"
      >
        <input
          name="name"
          required
          minLength={2}
          maxLength={80}
          className="ui-focus min-h-10 rounded-lg border px-3 text-sm"
          placeholder="Category name"
        />
        <input
          name="description"
          maxLength={300}
          className="ui-focus min-h-10 rounded-lg border px-3 text-sm"
          placeholder="Short description"
        />
        <Small disabled={pending}>Add category</Small>
      </form>
      <ul className="mt-4 grid gap-2 md:grid-cols-2">
        {categories.map((category) => (
          <li className="rounded-lg border p-3" key={category._id}>
            <div className="flex justify-between gap-3">
              <div>
                <p className="font-medium">{category.name}</p>
                <p className="mt-1 line-clamp-2 text-xs text-slate-500">
                  {category.description || "No description"}
                </p>
              </div>
              <Badge tone={category.isActive ? "success" : "neutral"}>
                {category.isActive ? "Active" : "Inactive"}
              </Badge>
            </div>
            <div className="mt-3 flex gap-3 text-xs font-semibold">
              <button
                disabled={pending}
                onClick={() => rename(category)}
                className="ui-focus text-indigo-700"
              >
                Rename
              </button>
              <button
                disabled={pending}
                onClick={() =>
                  void update(category, { isActive: !category.isActive })
                }
                className="ui-focus text-slate-600"
              >
                {category.isActive ? "Deactivate" : "Activate"}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SafeContent({ content }: { content: string }) {
  return (
    <>
      {content.split(/\n{2,}/).map((block, index) => {
        if (block.startsWith("```"))
          return (
            <pre
              className="overflow-x-auto rounded-lg bg-slate-950 p-4 text-sm text-white"
              key={index}
            >
              <code>{block.replace(/^```[^\n]*\n?|```$/g, "")}</code>
            </pre>
          );
        if (block.startsWith("### "))
          return (
            <h3 className="text-xl font-semibold" key={index}>
              {inline(block.slice(4))}
            </h3>
          );
        if (block.startsWith("## "))
          return (
            <h2 className="text-2xl font-semibold" key={index}>
              {inline(block.slice(3))}
            </h2>
          );
        if (block.startsWith("# "))
          return (
            <h1 className="text-3xl font-semibold" key={index}>
              {inline(block.slice(2))}
            </h1>
          );
        const lines = block.split("\n");
        if (lines.every((line) => /^[-*] /.test(line)))
          return (
            <ul className="list-disc space-y-2 pl-6" key={index}>
              {lines.map((line, item) => (
                <li key={`${item}-${line}`}>{inline(line.slice(2))}</li>
              ))}
            </ul>
          );
        if (lines.every((line) => /^\d+\. /.test(line)))
          return (
            <ol className="list-decimal space-y-2 pl-6" key={index}>
              {lines.map((line, item) => (
                <li key={`${item}-${line}`}>
                  {inline(line.replace(/^\d+\. /, ""))}
                </li>
              ))}
            </ol>
          );
        return (
          <p className="whitespace-pre-wrap leading-7" key={index}>
            {inline(block)}
          </p>
        );
      })}
    </>
  );
}
function inline(value: string): ReactNode {
  const token =
    /\[([^\]]+)]\((https?:\/\/[^\s)]+)\)|\*\*([^*]+)\*\*|`([^`]+)`/g;
  const nodes: ReactNode[] = [];
  let last = 0;
  let match = token.exec(value);
  while (match) {
    nodes.push(value.slice(last, match.index));
    nodes.push(
      match[3] ? (
        <strong key={match.index}>{match[3]}</strong>
      ) : match[4] ? (
        <code
          className="rounded bg-slate-100 px-1.5 py-0.5 text-sm"
          key={match.index}
        >
          {match[4]}
        </code>
      ) : (
        <a
          className="text-indigo-700 underline"
          href={match[2]}
          rel="noreferrer"
          target="_blank"
          key={match.index}
        >
          {match[1]}
        </a>
      ),
    );
    last = match.index + match[0].length;
    match = token.exec(value);
  }
  nodes.push(value.slice(last));
  return <Fragment>{nodes}</Fragment>;
}
function ArticleGrid({
  workspaceId,
  articles,
}: {
  workspaceId: string;
  articles: Article[];
}) {
  return (
    <div className="mt-4 grid gap-3 md:grid-cols-2">
      {articles.map((article) => (
        <Link
          key={article.id}
          to={`/workspaces/${workspaceId}/knowledge-base/articles/${article.slug}`}
          className="ui-focus group rounded-xl border p-4 hover:border-indigo-300"
        >
          <p className="text-xs font-medium text-indigo-700">
            {article.category?.name ?? "Article"}{" "}
            <span className="text-slate-400">
              · Updated {date(article.updatedAt)}
            </span>
          </p>
          <h3 className="mt-2 font-semibold group-hover:text-indigo-700">
            {article.title}
          </h3>
          <p className="mt-1 line-clamp-2 text-sm leading-6 text-slate-500">
            {article.summary}
          </p>
          <span className="mt-3 inline-block text-sm font-semibold text-indigo-700">
            Read article →
          </span>
        </Link>
      ))}
    </div>
  );
}
function Page({
  children,
  narrow = false,
}: {
  children: ReactNode;
  narrow?: boolean;
}) {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:py-12">
      <section
        className={`mx-auto rounded-2xl border bg-white p-5 shadow-sm sm:p-8 ${narrow ? "max-w-4xl" : "max-w-6xl"}`}
      >
        {children}
      </section>
    </main>
  );
}
function Breadcrumb({
  workspaceId,
  current,
}: {
  workspaceId: string;
  current?: string;
}) {
  return (
    <nav aria-label="Breadcrumb" className="flex min-w-0 gap-2 text-sm">
      <Link
        className="ui-focus shrink-0 font-medium text-indigo-700"
        to={`/workspaces/${workspaceId}`}
      >
        Workspace
      </Link>
      <span>/</span>
      <Link
        className="ui-focus shrink-0 font-medium text-indigo-700"
        to={`/workspaces/${workspaceId}/knowledge-base`}
      >
        Knowledge Base
      </Link>
      {current && (
        <>
          <span>/</span>
          <span className="truncate text-slate-500">{current}</span>
        </>
      )}
    </nav>
  );
}
function Pill({
  active,
  to,
  children,
}: {
  active: boolean;
  to: string;
  children: ReactNode;
}) {
  return (
    <Link
      to={to}
      className={`ui-focus shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium ${active ? "border-indigo-600 bg-indigo-600 text-white" : "text-slate-600"}`}
    >
      {children}
    </Link>
  );
}
function Heading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div>
      <h3 className="text-lg font-semibold">{title}</h3>
      <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
    </div>
  );
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
      <span>{label}</span>
      {children}
    </label>
  );
}
function Primary(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className="ui-focus min-h-9 rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white disabled:opacity-60"
    />
  );
}
function Small(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className="ui-focus min-h-9 rounded-lg border bg-white px-3 text-sm font-semibold text-slate-700 disabled:opacity-60"
    />
  );
}
function ErrorNotice({ message }: { message: string }) {
  return (
    <p
      role="alert"
      className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
    >
      {message}
    </p>
  );
}
function Empty({ title, description }: { title: string; description: string }) {
  return (
    <div className="mt-5 rounded-xl border border-dashed bg-slate-50 px-5 py-10 text-center">
      <p className="font-semibold">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-slate-500">
        {description}
      </p>
    </div>
  );
}
function Skeleton() {
  return (
    <div
      aria-label="Loading articles"
      className="mt-5 grid gap-3 md:grid-cols-2"
    >
      {[1, 2, 3].map((item) => (
        <div className="animate-pulse rounded-xl border p-4" key={item}>
          <div className="h-3 w-24 rounded bg-slate-200" />
          <div className="mt-4 h-4 w-2/3 rounded bg-slate-200" />
          <div className="mt-3 h-3 rounded bg-slate-100" />
        </div>
      ))}
    </div>
  );
}
function date(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(
    new Date(value),
  );
}
