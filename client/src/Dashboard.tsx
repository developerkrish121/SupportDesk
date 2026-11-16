import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "./api";

type Point = { bucket: string; count: number };
type Item = { key: string; count: number };
type Ticket = {
  id: string;
  ticketNumber: number;
  subject: string;
  status: string;
  priority: string;
};
type Data = {
  summary: {
    ticketsCreated?: number;
    currentBacklog?: number;
    assignedTotal?: number;
    actionableTotal?: number;
  };
  distributions: {
    status: Item[];
    priority: Item[];
    category?: Array<{ name: string; count: number }>;
  };
  trends: { created: Point[]; resolved?: Point[]; assignments?: Point[] };
  sla: {
    trackedTickets: number;
    untrackedTickets: number;
    firstResponse: {
      met: number;
      breached: number;
      pending: number;
      compliancePercentage: number | null;
    };
    resolution: {
      met: number;
      breached: number;
      pending: number;
      compliancePercentage: number | null;
    };
  };
  performance?: {
    averageFirstResponseMs: number | null;
    averageResolutionMs: number | null;
    completedFirstResponses: number;
    completedResolutions: number;
  };
  csat?: {
    totalResponses: number;
    averageRating: number | null;
    positivePercentage: number | null;
  };
  recentTickets: Ticket[];
  slaAttention?: Ticket[];
};

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border bg-white p-4">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
    </div>
  );
}

function Distribution({ title, data }: { title: string; data: Item[] }) {
  return (
    <section className="rounded-xl border bg-white p-5">
      <h2 className="font-semibold">{title}</h2>
      {data.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">No data in this period.</p>
      ) : (
        <>
          <div className="mt-4 h-64" aria-label={`${title} chart`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="key" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" name="Tickets" fill="#3157D5" />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="sr-only">
            {data.map((item) => `${item.key}: ${item.count}`).join(", ")}
          </p>
        </>
      )}
    </section>
  );
}

function Trend({
  created,
  comparison,
  name,
}: {
  created?: Point[];
  comparison: Point[];
  name: string;
}) {
  const values = comparison.map((item, index) => ({
    bucket: item.bucket,
    comparison: item.count,
    ...(created ? { created: created[index]?.count ?? 0 } : {}),
  }));
  return (
    <section className="rounded-xl border bg-white p-5 lg:col-span-2">
      <h2 className="font-semibold">
        {created ? "Created versus resolution events" : name}
      </h2>
      <div className="mt-4 h-72" aria-label="Ticket trend chart">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={values}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="bucket" minTickGap={28} />
            <YAxis allowDecimals={false} />
            <Tooltip />
            <Legend />
            {created && (
              <Line
                dataKey="created"
                name="Created"
                stroke="#3157D5"
                dot={false}
              />
            )}
            <Line
              dataKey="comparison"
              name={name}
              stroke="#16845B"
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

function Tickets({
  title,
  tickets,
  workspaceId,
}: {
  title: string;
  tickets: Ticket[];
  workspaceId: string;
}) {
  return (
    <section className="rounded-xl border bg-white p-5 lg:col-span-2">
      <h2 className="font-semibold">{title}</h2>
      {tickets.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">No tickets to show.</p>
      ) : (
        <ul className="mt-3 divide-y">
          {tickets.map((ticket) => (
            <li key={ticket.id} className="py-3">
              <Link
                className="font-medium text-blue-700"
                to={`/workspaces/${workspaceId}/tickets/${ticket.id}`}
              >
                #{ticket.ticketNumber} {ticket.subject}
              </Link>
              <span className="ml-2 text-sm text-slate-500">
                {ticket.status} · {ticket.priority}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function Dashboard({
  workspaceId,
  role,
}: {
  workspaceId: string;
  role: "admin" | "agent";
}) {
  const [range, setRange] = useState("30d");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const [query, setQuery] = useState("range=30d");
  const [data, setData] = useState<Data>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(
        await api<Data>(
          `/workspaces/${workspaceId}/dashboard/${role}?${query}`,
        ),
      );
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Unable to load dashboard.",
      );
    } finally {
      setLoading(false);
    }
  }, [query, role, workspaceId]);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setQuery(
      range === "custom"
        ? `range=custom&from=${encodeURIComponent(new Date(custom.from).toISOString())}&to=${encodeURIComponent(new Date(custom.to).toISOString())}`
        : `range=${range}`,
    );
  }
  const percent = (value: number | null) =>
    value === null ? "—" : `${value.toFixed(1)}%`;
  const duration = (value: number | null | undefined) => {
    if (value === null || value === undefined) return "—";
    const minutes = Math.round(value / 60_000);
    if (minutes >= 1_440) return `${(minutes / 1_440).toFixed(1)}d`;
    if (minutes >= 60) return `${(minutes / 60).toFixed(1)}h`;
    return `${minutes}m`;
  };

  return (
    <div className="mt-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">
            {role === "admin" ? "Workspace dashboard" : "Assigned dashboard"}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            UTC analytics from persisted workspace data
          </p>
        </div>
        <form onSubmit={apply} className="flex flex-wrap items-end gap-2">
          <label className="text-sm">
            Date range
            <select
              value={range}
              onChange={(event) => setRange(event.target.value)}
              className="ml-2 rounded-lg border px-3 py-2"
            >
              <option value="today">Today</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option>
              <option value="custom">Custom</option>
            </select>
          </label>
          {range === "custom" && (
            <>
              <input
                aria-label="From"
                type="datetime-local"
                required
                value={custom.from}
                onChange={(event) =>
                  setCustom((value) => ({ ...value, from: event.target.value }))
                }
                className="rounded-lg border px-3 py-2"
              />
              <input
                aria-label="To"
                type="datetime-local"
                required
                value={custom.to}
                onChange={(event) =>
                  setCustom((value) => ({ ...value, to: event.target.value }))
                }
                className="rounded-lg border px-3 py-2"
              />
            </>
          )}
          <button className="rounded-lg bg-blue-700 px-4 py-2 text-white">
            Apply
          </button>
        </form>
      </div>
      {loading && (
        <div
          aria-label="Loading dashboard"
          className="mt-6 grid animate-pulse gap-4 sm:grid-cols-2"
        >
          {[1, 2, 3, 4].map((item) => (
            <div key={item} className="h-24 rounded-xl bg-slate-200" />
          ))}
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-red-800"
        >
          {error}{" "}
          <button className="underline" onClick={() => void load()}>
            Retry
          </button>
        </div>
      )}
      {!loading && !error && data && (
        <>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {role === "admin" ? (
              <>
                <Metric
                  label="Tickets created"
                  value={data.summary.ticketsCreated ?? 0}
                />
                <Metric
                  label="Current backlog"
                  value={data.summary.currentBacklog ?? 0}
                />
                <Metric
                  label="First-response compliance"
                  value={percent(data.sla.firstResponse.compliancePercentage)}
                />
                <Metric
                  label="Resolution compliance"
                  value={percent(data.sla.resolution.compliancePercentage)}
                />
                <Metric
                  label="Average first response"
                  value={duration(data.performance?.averageFirstResponseMs)}
                />
                <Metric
                  label="Average resolution"
                  value={duration(data.performance?.averageResolutionMs)}
                />
                <Metric
                  label="Average CSAT"
                  value={
                    data.csat?.averageRating === null ||
                    data.csat?.averageRating === undefined
                      ? "—"
                      : `${data.csat.averageRating.toFixed(1)} / 5`
                  }
                />
                <Metric
                  label="Positive CSAT (4–5)"
                  value={percent(data.csat?.positivePercentage ?? null)}
                />
              </>
            ) : (
              <>
                <Metric
                  label="Currently assigned"
                  value={data.summary.assignedTotal ?? 0}
                />
                <Metric
                  label="Currently actionable"
                  value={data.summary.actionableTotal ?? 0}
                />
              </>
            )}
          </div>
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Distribution
              title="Status distribution"
              data={data.distributions.status}
            />
            <Distribution
              title="Priority distribution"
              data={data.distributions.priority}
            />
            {role === "admin" && (
              <Distribution
                title="Category distribution"
                data={(data.distributions.category ?? []).map((item) => ({
                  key: item.name,
                  count: item.count,
                }))}
              />
            )}
            {role === "admin" ? (
              <Trend
                created={data.trends.created}
                comparison={data.trends.resolved ?? []}
                name="Resolution events"
              />
            ) : (
              <Trend
                comparison={data.trends.assignments ?? []}
                name="Assignment events received"
              />
            )}
            <section className="rounded-xl border bg-white p-5 lg:col-span-2">
              <h2 className="font-semibold">
                {role === "agent"
                  ? "Currently assigned SLA workload"
                  : "SLA performance"}
              </h2>
              <p className="mt-2 text-sm">
                {data.sla.trackedTickets} tracked · {data.sla.untrackedTickets}{" "}
                untracked
              </p>
              <p className="mt-3 text-sm">
                First response: {data.sla.firstResponse.met} met ·{" "}
                {data.sla.firstResponse.breached} breached ·{" "}
                {data.sla.firstResponse.pending} pending (
                {percent(data.sla.firstResponse.compliancePercentage)})
                <br />
                Resolution: {data.sla.resolution.met} met ·{" "}
                {data.sla.resolution.breached} breached ·{" "}
                {data.sla.resolution.pending} pending (
                {percent(data.sla.resolution.compliancePercentage)})
              </p>
            </section>
            {role === "admin" && (
              <section className="rounded-xl border bg-white p-5 lg:col-span-2">
                <h2 className="font-semibold">Metric definitions</h2>
                <dl className="mt-3 grid gap-4 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="font-semibold text-slate-800">
                      Response and resolution averages
                    </dt>
                    <dd className="mt-1 text-slate-500">
                      Elapsed UTC time from ticket creation to the persisted
                      completed milestone. Pending tickets are excluded.
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-slate-800">
                      SLA compliance
                    </dt>
                    <dd className="mt-1 text-slate-500">
                      Persisted met outcomes divided by met plus breached
                      outcomes for tickets created in this period.
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-slate-800">
                      Customer satisfaction
                    </dt>
                    <dd className="mt-1 text-slate-500">
                      Average valid rating submitted in this period. Positive
                      means ratings of 4 or 5.
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-slate-800">
                      Current backlog
                    </dt>
                    <dd className="mt-1 text-slate-500">
                      Current Open, In Progress, and Pending tickets, shown
                      separately from period ticket volume.
                    </dd>
                  </div>
                </dl>
              </section>
            )}
            {role === "agent" && (
              <Tickets
                title="SLA warnings and breaches"
                tickets={data.slaAttention ?? []}
                workspaceId={workspaceId}
              />
            )}
            <Tickets
              title="Recent tickets"
              tickets={data.recentTickets}
              workspaceId={workspaceId}
            />
          </div>
        </>
      )}
    </div>
  );
}
