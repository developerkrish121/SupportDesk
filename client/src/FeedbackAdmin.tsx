import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "./api";
import { Badge } from "./ui";

type Analytics = {
  summary: {
    totalResponses: number;
    averageRating: number;
    positivePercentage: number;
  };
  distribution: Array<{ rating: number; count: number }>;
  trend: Array<{ bucket: string; count: number; averageRating: number }>;
};
type Item = {
  id: string;
  ticket: {
    _id: string;
    ticketNumber: number;
    subject: string;
    status: string;
    categoryId?: { _id: string; name: string };
  };
  customer: { userId: { name: string } };
  rating: number;
  comment?: string;
  createdAt: string;
};
type Category = { _id?: string; id?: string; name: string };
type Pagination = { page: number; pages: number; total: number };
type Filters = {
  range: string;
  from: string;
  to: string;
  search: string;
  rating: string;
  status: string;
  category: string;
};
const initial: Filters = {
  range: "30d",
  from: "",
  to: "",
  search: "",
  rating: "",
  status: "",
  category: "",
};

function periodQuery(filters: Filters) {
  const query = new URLSearchParams({ range: filters.range });
  if (filters.range === "custom") {
    query.set("from", new Date(filters.from).toISOString());
    query.set("to", new Date(filters.to).toISOString());
  }
  return query;
}

export function FeedbackAdmin({ workspaceId }: { workspaceId: string }) {
  const [filters, setFilters] = useState(initial);
  const [applied, setApplied] = useState(initial);
  const [analytics, setAnalytics] = useState<Analytics>();
  const [items, setItems] = useState<Item[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [pagination, setPagination] = useState<Pagination>({
    page: 1,
    pages: 1,
    total: 0,
  });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const period = periodQuery(applied);
      const listQuery = new URLSearchParams(period);
      listQuery.set("page", String(page));
      for (const key of ["search", "rating", "status", "category"] as const)
        if (applied[key]) listQuery.set(key, applied[key]);
      const [summary, list, categoryResult] = await Promise.all([
        api<Analytics>(
          `/workspaces/${workspaceId}/feedback/analytics?${period}`,
        ),
        api<{ feedback: Item[]; pagination: Pagination }>(
          `/workspaces/${workspaceId}/feedback?${listQuery}`,
        ),
        api<{ categories: Category[] }>(
          `/workspaces/${workspaceId}/categories`,
        ),
      ]);
      setAnalytics(summary);
      setItems(list.feedback);
      setPagination(list.pagination);
      setCategories(categoryResult.categories);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to load customer feedback.",
      );
    } finally {
      setLoading(false);
    }
  }, [applied, page, workspaceId]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setApplied(filters);
  }
  function clear() {
    setFilters(initial);
    setApplied(initial);
    setPage(1);
  }

  return (
    <section className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <header className="flex flex-col gap-4 border-b border-slate-200 px-5 py-5 sm:px-6 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">
            Quality reporting
          </p>
          <h2 className="mt-1 text-xl font-bold tracking-tight text-slate-950">
            Customer feedback
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Review immutable satisfaction responses from resolved tickets.
          </p>
        </div>
        {analytics && (
          <p className="rounded-lg bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700">
            {analytics.summary.totalResponses} responses in period
          </p>
        )}
      </header>

      <form
        className="border-b border-slate-200 bg-slate-50/60 p-5 sm:p-6"
        onSubmit={apply}
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Search">
            <input
              className="ui-focus mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 font-normal"
              onChange={(event) =>
                setFilters((value) => ({
                  ...value,
                  search: event.target.value,
                }))
              }
              placeholder="Ticket number or subject"
              type="search"
              value={filters.search}
            />
          </Field>
          <Field label="Rating">
            <select
              className="ui-focus mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 font-normal"
              onChange={(event) =>
                setFilters((value) => ({
                  ...value,
                  rating: event.target.value,
                }))
              }
              value={filters.rating}
            >
              <option value="">All ratings</option>
              {[5, 4, 3, 2, 1].map((rating) => (
                <option key={rating} value={rating}>
                  {rating} stars
                </option>
              ))}
            </select>
          </Field>
          <Field label="Ticket status">
            <select
              className="ui-focus mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 font-normal"
              onChange={(event) =>
                setFilters((value) => ({
                  ...value,
                  status: event.target.value,
                }))
              }
              value={filters.status}
            >
              <option value="">All statuses</option>
              {["Open", "In Progress", "Pending", "Resolved", "Closed"].map(
                (status) => (
                  <option key={status}>{status}</option>
                ),
              )}
            </select>
          </Field>
          <Field label="Category">
            <select
              className="ui-focus mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 font-normal"
              onChange={(event) =>
                setFilters((value) => ({
                  ...value,
                  category: event.target.value,
                }))
              }
              value={filters.category}
            >
              <option value="">All categories</option>
              {categories.map((category) => (
                <option
                  key={category.id ?? category._id}
                  value={category.id ?? category._id}
                >
                  {category.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Date range">
            <select
              className="ui-focus mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 font-normal"
              onChange={(event) =>
                setFilters((value) => ({ ...value, range: event.target.value }))
              }
              value={filters.range}
            >
              <option value="today">Today</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option>
              <option value="custom">Custom</option>
            </select>
          </Field>
          {filters.range === "custom" && (
            <>
              <Field label="From">
                <input
                  className="ui-focus mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 font-normal"
                  onChange={(event) =>
                    setFilters((value) => ({
                      ...value,
                      from: event.target.value,
                    }))
                  }
                  required
                  type="datetime-local"
                  value={filters.from}
                />
              </Field>
              <Field label="To">
                <input
                  className="ui-focus mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 font-normal"
                  onChange={(event) =>
                    setFilters((value) => ({
                      ...value,
                      to: event.target.value,
                    }))
                  }
                  required
                  type="datetime-local"
                  value={filters.to}
                />
              </Field>
            </>
          )}
        </div>
        <div className="mt-4 flex gap-2">
          <button className="ui-focus min-h-10 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white">
            Apply filters
          </button>
          <button
            className="ui-focus min-h-10 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700"
            onClick={clear}
            type="button"
          >
            Clear
          </button>
        </div>
      </form>

      {error && (
        <div
          role="alert"
          className="m-5 rounded-lg bg-red-50 p-4 text-sm text-red-700 sm:m-6"
        >
          {error}{" "}
          <button
            className="font-semibold underline"
            onClick={() => void load()}
          >
            Retry
          </button>
        </div>
      )}
      {loading ? (
        <div
          aria-label="Loading feedback"
          className="grid animate-pulse gap-3 p-6 sm:grid-cols-3"
        >
          {[1, 2, 3].map((value) => (
            <div className="h-24 rounded-xl bg-slate-100" key={value} />
          ))}
        </div>
      ) : (
        !error && (
          <>
            {analytics && (
              <>
                <div className="grid gap-px bg-slate-200 sm:grid-cols-3">
                  <Metric
                    label="Total responses"
                    value={`${analytics.summary.totalResponses}`}
                  />
                  <Metric
                    label="Average rating"
                    value={
                      analytics.summary.totalResponses
                        ? `${analytics.summary.averageRating.toFixed(1)} / 5`
                        : "—"
                    }
                  />
                  <Metric
                    label="Positive rate (4–5)"
                    value={
                      analytics.summary.totalResponses
                        ? `${analytics.summary.positivePercentage.toFixed(1)}%`
                        : "—"
                    }
                  />
                </div>
                <div className="grid gap-5 border-b border-slate-200 p-5 sm:p-6 lg:grid-cols-2">
                  <Chart data={analytics.distribution} kind="distribution" />
                  <Chart data={analytics.trend} kind="trend" />
                </div>
              </>
            )}
            {items.length ? (
              <ul className="divide-y divide-slate-200">
                {items.map((item) => (
                  <li className="p-5 sm:px-6" key={item.id}>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            className="font-semibold text-indigo-700 hover:text-indigo-900"
                            to={`/workspaces/${workspaceId}/tickets/${item.ticket._id}`}
                          >
                            #{item.ticket.ticketNumber} {item.ticket.subject}
                          </Link>
                          <Badge>{item.ticket.status}</Badge>
                          {item.ticket.categoryId && (
                            <Badge>{item.ticket.categoryId.name}</Badge>
                          )}
                        </div>
                        <p className="mt-2 text-sm text-slate-500">
                          Submitted by {item.customer.userId.name}
                        </p>
                        {item.comment && (
                          <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">
                            {item.comment}
                          </p>
                        )}
                      </div>
                      <div className="shrink-0 sm:text-right">
                        <p
                          aria-label={`${item.rating} out of 5 stars`}
                          className="text-lg text-amber-500"
                        >
                          {"★".repeat(item.rating)}
                          <span className="text-slate-200">
                            {"★".repeat(5 - item.rating)}
                          </span>
                        </p>
                        <time className="mt-1 block text-xs text-slate-500">
                          {new Intl.DateTimeFormat(undefined, {
                            dateStyle: "medium",
                            timeStyle: "short",
                          }).format(new Date(item.createdAt))}
                        </time>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="p-12 text-center">
                <p className="font-semibold text-slate-800">
                  No feedback found
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  Try another date range or filter.
                </p>
              </div>
            )}
            {pagination.pages > 1 && (
              <footer className="flex items-center justify-between border-t border-slate-200 px-5 py-4 text-sm text-slate-500 sm:px-6">
                <span>
                  Page {pagination.page} of {pagination.pages} ·{" "}
                  {pagination.total} responses
                </span>
                <div className="flex gap-2">
                  <button
                    className="ui-focus rounded-lg border px-3 py-2 font-semibold disabled:opacity-50"
                    disabled={page <= 1}
                    onClick={() => setPage((value) => value - 1)}
                  >
                    Previous
                  </button>
                  <button
                    className="ui-focus rounded-lg border px-3 py-2 font-semibold disabled:opacity-50"
                    disabled={page >= pagination.pages}
                    onClick={() => setPage((value) => value + 1)}
                  >
                    Next
                  </button>
                </div>
              </footer>
            )}
          </>
        )
      )}
    </section>
  );
}

function Field({
  children,
  label,
}: {
  children: React.ReactNode;
  label: string;
}) {
  return (
    <label className="text-sm font-semibold text-slate-700">
      {label}
      {children}
    </label>
  );
}
function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-white px-5 py-4 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <strong className="mt-1 block text-2xl text-slate-950">{value}</strong>
    </div>
  );
}
function Chart({
  data,
  kind,
}: {
  data: Array<Record<string, number | string>>;
  kind: "distribution" | "trend";
}) {
  return (
    <section>
      <h3 className="font-semibold text-slate-900">
        {kind === "distribution"
          ? "Rating distribution"
          : "Average rating trend"}
      </h3>
      <div className="mt-3 h-60" aria-label={`${kind} chart`}>
        <ResponsiveContainer width="100%" height="100%">
          {kind === "distribution" ? (
            <BarChart data={data}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="rating" />
              <YAxis allowDecimals={false} />
              <Tooltip />
              <Bar dataKey="count" fill="#4f46e5" />
            </BarChart>
          ) : (
            <LineChart data={data}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="bucket" minTickGap={28} />
              <YAxis domain={[0, 5]} />
              <Tooltip />
              <Line dataKey="averageRating" stroke="#059669" dot={false} />
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
    </section>
  );
}
