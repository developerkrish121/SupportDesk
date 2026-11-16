import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "./api";
import { realtime } from "./realtime";
import { Badge } from "./ui";

type Notification = {
  _id: string;
  workspaceId: string;
  ticketId: string;
  type: string;
  isRead: boolean;
  createdAt: string;
};
type Result = {
  notifications: Notification[];
  unread: number;
  pagination: { page: number; pages: number; total: number };
};
const descriptions: Record<string, { title: string; detail: string }> = {
  PUBLIC_REPLY: {
    title: "New public reply",
    detail: "A new reply was added to a ticket you can access.",
  },
  INTERNAL_NOTE: {
    title: "New internal note",
    detail: "A staff-only note was added to a ticket.",
  },
  SLA_FIRST_RESPONSE_WARNING: {
    title: "First-response SLA warning",
    detail: "A ticket is approaching its first-response deadline.",
  },
  SLA_FIRST_RESPONSE_BREACH: {
    title: "First-response SLA breached",
    detail: "A ticket passed its first-response deadline.",
  },
  SLA_RESOLUTION_WARNING: {
    title: "Resolution SLA warning",
    detail: "A ticket is approaching its resolution deadline.",
  },
  SLA_RESOLUTION_BREACH: {
    title: "Resolution SLA breached",
    detail: "A ticket passed its resolution deadline.",
  },
};

export function Notifications() {
  const [items, setItems] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const request = useRef(0);

  const load = useCallback(async (nextPage = 1, append = false) => {
    const id = ++request.current;
    setLoading(true);
    try {
      const result = await api<Result>(
        `/notifications?page=${nextPage}&limit=10`,
      );
      if (id !== request.current) return;
      setItems((current) =>
        append
          ? dedupe([...current, ...result.notifications])
          : result.notifications,
      );
      setUnread(result.unread);
      setPage(result.pagination.page);
      setPages(result.pagination.pages);
      setTotal(result.pagination.total);
      setError("");
    } catch (caught) {
      if (id === request.current)
        setError(
          caught instanceof Error
            ? caught.message
            : "Unable to load notifications.",
        );
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => void load(), 0);
    const socket = realtime();
    const synchronize = () => void load();
    socket.on("connect", synchronize);
    socket.on("notification:updated", synchronize);
    return () => {
      window.clearTimeout(initialLoad);
      request.current += 1;
      socket.off("connect", synchronize);
      socket.off("notification:updated", synchronize);
    };
  }, [load]);

  async function toggle(item: Notification) {
    if (pending.has(item._id)) return;
    setPending((current) => new Set(current).add(item._id));
    setError("");
    try {
      await api(
        `/notifications/${item._id}/${item.isRead ? "unread" : "read"}`,
        { method: "PATCH", body: "{}" },
      );
      setItems((current) =>
        current.map((value) =>
          value._id === item._id ? { ...value, isRead: !item.isRead } : value,
        ),
      );
      setUnread((value) => Math.max(0, value + (item.isRead ? 1 : -1)));
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to update notification.",
      );
    } finally {
      setPending((current) => {
        const next = new Set(current);
        next.delete(item._id);
        return next;
      });
    }
  }

  async function markAll() {
    if (!unread || pending.has("all")) return;
    setPending((current) => new Set(current).add("all"));
    setError("");
    try {
      await api("/notifications/read-all", {
        method: "PATCH",
        body: "{}",
      });
      setItems((current) => current.map((item) => ({ ...item, isRead: true })));
      setUnread(0);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to mark notifications as read.",
      );
    } finally {
      setPending((current) => {
        const next = new Set(current);
        next.delete("all");
        return next;
      });
    }
  }

  return (
    <section
      className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
      aria-labelledby="notifications-heading"
    >
      <header className="flex flex-col justify-between gap-4 border-b border-slate-200 px-5 py-5 sm:flex-row sm:items-center sm:px-6">
        <div>
          <div className="flex items-center gap-2">
            <h2
              id="notifications-heading"
              className="text-xl font-bold tracking-tight text-slate-950"
            >
              Notifications
            </h2>
            {unread > 0 && <Badge tone="primary">{unread} unread</Badge>}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Ticket replies, internal activity, and SLA updates intended for you.
          </p>
        </div>
        <button
          disabled={!unread || pending.has("all")}
          onClick={() => void markAll()}
          className="ui-focus min-h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 disabled:opacity-50"
        >
          {pending.has("all") ? "Updating…" : "Mark all as read"}
        </button>
      </header>
      {error && (
        <div
          role="alert"
          className="m-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}
      {loading && items.length === 0 ? (
        <Loading />
      ) : items.length === 0 ? (
        <div className="px-5 py-14 text-center">
          <div
            className="mx-auto flex size-11 items-center justify-center rounded-full bg-slate-100 text-slate-500"
            aria-hidden="true"
          >
            ✓
          </div>
          <p className="mt-3 font-semibold text-slate-800">
            You’re all caught up
          </p>
          <p className="mt-1 text-sm text-slate-500">
            New ticket and SLA activity will appear here.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-200">
          {items.map((item) => {
            const copy = descriptions[item.type] ?? {
              title: "Ticket notification",
              detail: "A ticket you can access was updated.",
            };
            return (
              <li
                key={item._id}
                className={`px-5 py-4 sm:px-6 ${item.isRead ? "bg-white" : "bg-indigo-50/45"}`}
              >
                <div className="flex gap-3">
                  <span
                    aria-hidden="true"
                    className={`mt-1 size-2 shrink-0 rounded-full ${item.isRead ? "bg-slate-200" : "bg-indigo-500"}`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p
                        className={`font-semibold ${item.isRead ? "text-slate-700" : "text-slate-950"}`}
                      >
                        {copy.title}
                      </p>
                      <time
                        className="text-xs text-slate-400"
                        dateTime={item.createdAt}
                      >
                        {relativeTime(item.createdAt)}
                      </time>
                    </div>
                    <p className="mt-1 break-words text-sm leading-6 text-slate-500">
                      {copy.detail}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <Link
                        to={`/workspaces/${item.workspaceId}/tickets/${item.ticketId}`}
                        className="ui-focus text-sm font-semibold text-indigo-700"
                      >
                        Open ticket →
                      </Link>
                      <button
                        disabled={pending.has(item._id)}
                        onClick={() => void toggle(item)}
                        className="ui-focus text-xs font-semibold text-slate-500 disabled:opacity-50"
                      >
                        {pending.has(item._id)
                          ? "Updating…"
                          : item.isRead
                            ? "Mark unread"
                            : "Mark read"}
                      </button>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {items.length > 0 && (
        <footer className="flex items-center justify-between gap-3 border-t border-slate-200 px-5 py-4 text-sm text-slate-500 sm:px-6">
          <span>
            Showing {items.length} of {total}
          </span>
          {page < pages && (
            <button
              disabled={loading}
              onClick={() => void load(page + 1, true)}
              className="ui-focus rounded-lg border border-slate-300 px-3 py-2 font-semibold text-slate-700 disabled:opacity-50"
            >
              {loading ? "Loading…" : "Load more"}
            </button>
          )}
        </footer>
      )}
    </section>
  );
}

function dedupe(items: Notification[]) {
  return Array.from(new Map(items.map((item) => [item._id, item])).values());
}
function relativeTime(value: string) {
  const seconds = Math.round((new Date(value).getTime() - Date.now()) / 1000);
  const formatter = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  if (Math.abs(seconds) < 60) return formatter.format(seconds, "second");
  const minutes = Math.round(seconds / 60);
  if (Math.abs(minutes) < 60) return formatter.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return formatter.format(hours, "hour");
  return formatter.format(Math.round(hours / 24), "day");
}
function Loading() {
  return (
    <div aria-label="Loading notifications" className="space-y-1 p-5">
      {[1, 2, 3].map((item) => (
        <div className="animate-pulse rounded-lg p-4" key={item}>
          <div className="h-4 w-48 rounded bg-slate-200" />
          <div className="mt-3 h-3 rounded bg-slate-100" />
        </div>
      ))}
    </div>
  );
}
