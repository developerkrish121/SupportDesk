import { useCallback, useEffect, useState } from "react";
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
  ticket: { _id: string; ticketNumber: number; subject: string };
  customer: { userId: { name: string } };
  rating: number;
  comment?: string;
};

export function FeedbackAdmin({ workspaceId }: { workspaceId: string }) {
  const [range, setRange] = useState("30d");
  const [analytics, setAnalytics] = useState<Analytics>();
  const [items, setItems] = useState<Item[]>([]);
  const [error, setError] = useState("");
  const load = useCallback(
    () =>
      Promise.all([
        api<Analytics>(
          `/workspaces/${workspaceId}/feedback/analytics?range=${range}`,
        ),
        api<{ feedback: Item[] }>(
          `/workspaces/${workspaceId}/feedback?range=${range}`,
        ),
      ])
        .then(([summary, list]) => {
          setAnalytics(summary);
          setItems(list.feedback);
          setError("");
        })
        .catch((caught: Error) => setError(caught.message)),
    [range, workspaceId],
  );
  useEffect(() => void load(), [load]);

  return (
    <section className="mt-8 rounded-2xl border bg-white p-6 shadow-sm">
      <div className="flex justify-between">
        <h2 className="text-2xl font-semibold">Customer feedback</h2>
        <select
          value={range}
          onChange={(event) => setRange(event.target.value)}
          className="rounded-lg border px-3"
        >
          <option value="today">Today</option>
          <option value="7d">7 days</option>
          <option value="30d">30 days</option>
          <option value="90d">90 days</option>
        </select>
      </div>
      {error && (
        <p role="alert" className="mt-4 text-red-700">
          {error}{" "}
          <button onClick={() => void load()} className="underline">
            Retry
          </button>
        </p>
      )}
      {analytics && (
        <>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <Metric
              label="Total responses"
              value={`${analytics.summary.totalResponses}`}
            />
            <Metric
              label="Average customer rating"
              value={analytics.summary.averageRating.toFixed(1)}
            />
            <Metric
              label="Positive feedback rate"
              value={`${analytics.summary.positivePercentage.toFixed(1)}%`}
            />
          </div>
          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            <Chart data={analytics.distribution} kind="distribution" />
            <Chart data={analytics.trend} kind="trend" />
          </div>
        </>
      )}
      {items.length ? (
        <ul className="mt-5 divide-y">
          {items.map((item) => (
            <li className="py-3 text-sm" key={item.id}>
              <Link
                className="font-medium text-blue-700"
                to={`/workspaces/${workspaceId}/tickets/${item.ticket._id}`}
              >
                #{item.ticket.ticketNumber} {item.ticket.subject}
              </Link>
              <span className="ml-2">
                {item.rating}/5 · {item.customer.userId.name}
              </span>
              {item.comment && (
                <p className="mt-1 text-slate-600">{item.comment}</p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        !error && (
          <p className="mt-4 text-sm text-slate-500">
            No feedback in this period.
          </p>
        )
      )}
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-slate-50 p-4">
      <p className="text-sm text-slate-500">{label}</p>
      <strong className="text-2xl">{value}</strong>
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
    <div className="h-60 rounded-lg border p-3" aria-label={`${kind} chart`}>
      <ResponsiveContainer width="100%" height="100%">
        {kind === "distribution" ? (
          <BarChart data={data}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="rating" />
            <YAxis allowDecimals={false} />
            <Tooltip />
            <Bar dataKey="count" fill="#3157D5" />
          </BarChart>
        ) : (
          <LineChart data={data}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="bucket" />
            <YAxis />
            <Tooltip />
            <Line dataKey="averageRating" stroke="#16845B" />
          </LineChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
