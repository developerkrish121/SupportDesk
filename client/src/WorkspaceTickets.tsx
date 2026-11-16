import { type FormEvent, useEffect, useMemo, useState } from "react";
import { api } from "./api";
import { Conversation } from "./Conversation";
import { CategoryAdmin } from "./CategoryAdmin";
import { realtime } from "./realtime";
import {
  CustomerFeedback,
  FeedbackCard,
  type TicketFeedback,
} from "./Feedback";
import {
  TicketCreateForm,
  type TicketFilters,
  type TicketListItem,
  type TicketMember,
  TicketQueue,
  type TicketRole,
} from "./TicketManagement";
import {
  type DetailedTicket,
  TicketDetail,
  type TicketActivity,
} from "./TicketDetail";

type Role = TicketRole;
type Category = import("./TicketManagement").TicketCategory;
type Member = TicketMember;
type Ticket = TicketListItem & DetailedTicket;

const emptyFilters: TicketFilters = {
  search: "",
  status: "",
  priority: "",
  category: "",
  assignee: "",
  sort: "newest",
};
type Activity = TicketActivity;

const transitions: Record<string, string[]> = {
  Open: ["In Progress"],
  "In Progress": ["Pending", "Resolved"],
  Pending: ["In Progress", "Resolved"],
  Resolved: ["Closed"],
  Closed: [],
};

export function WorkspaceTickets({
  workspaceId,
  role,
  initialTicketId,
  view = "tickets",
}: {
  workspaceId: string;
  role: Role;
  initialTicketId?: string;
  view?: "tickets" | "create-ticket" | "ticket-categories";
}) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [selected, setSelected] = useState<{
    ticket: Ticket;
    activities: Activity[];
    feedback?: TicketFeedback | null;
  }>();
  const [detailLoading, setDetailLoading] = useState(Boolean(initialTicketId));
  const [detailError, setDetailError] = useState("");
  const [message, setMessage] = useState("");
  const [listError, setListError] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [detailAction, setDetailAction] = useState("");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [filters, setFilters] = useState<TicketFilters>(emptyFilters);
  const [appliedFilters, setAppliedFilters] =
    useState<TicketFilters>(emptyFilters);
  const [refreshKey, setRefreshKey] = useState(0);

  const refresh = () => {
    setLoading(true);
    setListError("");
    setRefreshKey((value) => value + 1);
  };

  useEffect(() => {
    let active = true;
    async function loadReferenceData() {
      try {
        const categoryResult = await api<{ categories: Category[] }>(
          `/workspaces/${workspaceId}/categories`,
        );
        if (!active) return;
        setCategories(categoryResult.categories);
        if (role === "admin") {
          const result = await api<{ members: Member[] }>(
            `/workspaces/${workspaceId}/members`,
          );
          if (active) setMembers(result.members);
        }
      } catch (error) {
        if (active)
          setMessage(
            error instanceof Error
              ? error.message
              : "Unable to load workspace.",
          );
      }
    }
    void loadReferenceData();
    return () => {
      active = false;
    };
  }, [workspaceId, role, refreshKey]);

  const queryString = useMemo(() => {
    const query = new URLSearchParams({
      page: String(page),
      limit: "10",
      sort: appliedFilters.sort,
    });
    for (const key of [
      "search",
      "status",
      "priority",
      "category",
      "assignee",
    ] as const)
      if (appliedFilters[key]) query.set(key, appliedFilters[key]);
    return query.toString();
  }, [appliedFilters, page]);

  useEffect(() => {
    let active = true;
    void api<{
      tickets: Ticket[];
      pagination: { page: number; pages: number; total: number };
    }>(`/workspaces/${workspaceId}/tickets?${queryString}`)
      .then((result) => {
        if (!active) return;
        setTickets(result.tickets);
        setPages(Math.max(1, result.pagination.pages));
        setTotal(result.pagination.total);
        if (result.pagination.pages > 0 && page > result.pagination.pages)
          setPage(result.pagination.pages);
      })
      .catch((error: unknown) => {
        if (active)
          setListError(
            error instanceof Error ? error.message : "Unable to load tickets.",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, queryString, refreshKey, workspaceId]);

  useEffect(() => {
    if (!initialTicketId) return;
    const timer = window.setTimeout(() => {
      setDetailLoading(true);
      setDetailError("");
      void api<{
        ticket: Ticket;
        activities: Activity[];
      }>(`/workspaces/${workspaceId}/tickets/${initialTicketId}`)
        .then(setSelected)
        .catch((error: unknown) =>
          setDetailError(
            error instanceof Error ? error.message : "Unable to open ticket.",
          ),
        )
        .finally(() => setDetailLoading(false));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialTicketId, workspaceId]);

  useEffect(() => {
    const socket = realtime();
    const subscribe = () => {
      if (role === "admin") socket.emit("workspace:subscribe", { workspaceId });
    };
    const update = (event: { ticketId: string }) => {
      void refresh();
      if (selected?.ticket.id === event.ticketId)
        void openTicket(event.ticketId);
    };
    socket.on("connect", subscribe);
    socket.on("ticket:updated", update);
    if (socket.connected) subscribe();
    return () => {
      socket.off("connect", subscribe);
      socket.off("ticket:updated", update);
    };
  });

  async function submit(
    event: FormEvent<HTMLFormElement>,
    path: string,
    method: "POST" | "PATCH",
    after = refresh,
  ) {
    event.preventDefault();
    setMessage("");
    try {
      const values: Record<string, FormDataEntryValue | null> =
        Object.fromEntries(new FormData(event.currentTarget));
      Object.keys(values).forEach(
        (key) => values[key] === "" && delete values[key],
      );
      await api(path, { method, body: JSON.stringify(values) });
      event.currentTarget.reset();
      await after();
      setMessage("Saved successfully.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Request failed.");
    }
  }

  async function openTicket(id: string) {
    try {
      setSelected(await api(`/workspaces/${workspaceId}/tickets/${id}`));
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Unable to open ticket.",
      );
    }
  }

  async function createTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setMessage("");
    const form = event.currentTarget;
    try {
      const values = Object.fromEntries(new FormData(form));
      await api(`/workspaces/${workspaceId}/tickets`, {
        method: "POST",
        body: JSON.stringify(values),
      });
      form.reset();
      setPage(1);
      refresh();
      setMessage("Ticket created successfully.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Request failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function updateTicket(
    event: FormEvent<HTMLFormElement>,
    action: "assignment" | "priority" | "status",
  ) {
    event.preventDefault();
    if (!selected || detailAction) return;
    setDetailAction(action);
    setMessage("");
    try {
      const values: Record<string, FormDataEntryValue | null> =
        Object.fromEntries(new FormData(event.currentTarget));
      Object.keys(values).forEach(
        (key) => values[key] === "" && delete values[key],
      );
      if (action === "assignment" && !values.assigneeId)
        values.assigneeId = null;
      await api(
        `/workspaces/${workspaceId}/tickets/${selected.ticket.id}/${action}`,
        { method: "PATCH", body: JSON.stringify(values) },
      );
      await openTicket(selected.ticket.id);
      refresh();
      setMessage(
        `${action[0]?.toUpperCase()}${action.slice(1)} updated successfully.`,
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Request failed.");
    } finally {
      setDetailAction("");
    }
  }

  const activeCategories = categories.filter((category) => category.isActive);
  const customers = members.filter(
    (member) => member.role === "customer" && member.status === "active",
  );
  const agents = members.filter(
    (member) => member.role === "agent" && member.status === "active",
  );
  const availableTransitions = selected
    ? role === "customer"
      ? selected.ticket.status === "Resolved"
        ? ["In Progress"]
        : []
      : (transitions[selected.ticket.status] ?? [])
    : [];

  if (initialTicketId) {
    if (detailLoading)
      return (
        <div
          className="mt-8 rounded-xl border border-slate-200 bg-white p-8 shadow-sm"
          aria-label="Loading ticket details"
          role="status"
        >
          <div className="h-6 w-32 animate-pulse rounded bg-slate-100" />
          <div className="mt-5 h-10 max-w-xl animate-pulse rounded bg-slate-100" />
          <div className="mt-8 h-48 animate-pulse rounded bg-slate-100" />
        </div>
      );
    if (detailError || !selected)
      return (
        <div className="mt-8 rounded-xl border border-red-200 bg-red-50 p-6">
          <h1 className="font-semibold text-red-900">Ticket unavailable</h1>
          <p className="mt-2 text-sm text-red-700" role="alert">
            {detailError || "The requested ticket could not be loaded."}
          </p>
          <a
            className="mt-4 inline-block text-sm font-semibold text-indigo-700"
            href={`/workspaces/${workspaceId}#tickets`}
          >
            Return to tickets
          </a>
        </div>
      );
    const controls =
      role === "customer" ? (
        availableTransitions.length ? (
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold">Ticket status</h2>
            <p className="mt-1 text-sm text-slate-600">
              Reopen this ticket if you still need help.
            </p>
            <form
              className="mt-4 space-y-2"
              onSubmit={(event) => updateTicket(event, "status")}
            >
              <input
                type="hidden"
                name="status"
                value={availableTransitions[0]}
              />
              <button
                className="h-9 w-full rounded-lg bg-indigo-600 text-sm font-semibold text-white disabled:opacity-50"
                disabled={Boolean(detailAction)}
              >
                {detailAction === "status" ? "Reopening…" : "Reopen ticket"}
              </button>
            </form>
            {message && (
              <p className="mt-3 text-sm text-slate-700" role="status">
                {message}
              </p>
            )}
          </section>
        ) : undefined
      ) : (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-semibold">Ticket controls</h2>
          <div className="mt-4 space-y-4">
            {role === "admin" && (
              <form
                className="space-y-2"
                onSubmit={(event) => updateTicket(event, "assignment")}
              >
                <label
                  className="block text-xs font-semibold text-slate-600"
                  htmlFor="ticket-assignee"
                >
                  Assignee
                </label>
                <select
                  key={`${selected.ticket.id}-${selected.ticket.assignee?._id ?? "unassigned"}-${agents.length}`}
                  id="ticket-assignee"
                  name="assigneeId"
                  defaultValue={selected.ticket.assignee?._id ?? ""}
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                >
                  <option value="">Unassigned</option>
                  {agents.map((agent) => (
                    <option key={agent.id} value={agent.id}>
                      {agent.user.name}
                    </option>
                  ))}
                </select>
                <button
                  className="h-9 w-full rounded-lg border border-slate-300 text-sm font-semibold disabled:opacity-50"
                  disabled={Boolean(detailAction)}
                >
                  {detailAction === "assignment"
                    ? "Saving…"
                    : "Save assignment"}
                </button>
              </form>
            )}
            <form
              className="space-y-2"
              onSubmit={(event) => updateTicket(event, "priority")}
            >
              <label
                className="block text-xs font-semibold text-slate-600"
                htmlFor="ticket-priority"
              >
                Priority
              </label>
              <select
                id="ticket-priority"
                name="priority"
                defaultValue={selected.ticket.priority}
                className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              >
                {["Low", "Medium", "High", "Urgent"].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
              <button
                className="h-9 w-full rounded-lg border border-slate-300 text-sm font-semibold disabled:opacity-50"
                disabled={Boolean(detailAction)}
              >
                {detailAction === "priority" ? "Updating…" : "Update priority"}
              </button>
            </form>
            {availableTransitions.length > 0 && (
              <form
                className="space-y-2 border-t border-slate-200 pt-4"
                onSubmit={(event) => updateTicket(event, "status")}
              >
                <label
                  className="block text-xs font-semibold text-slate-600"
                  htmlFor="ticket-status"
                >
                  Status
                </label>
                <select
                  id="ticket-status"
                  name="status"
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                >
                  {availableTransitions.map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
                {availableTransitions.includes("Pending") && (
                  <input
                    name="reason"
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                    placeholder="Reason required for Pending"
                  />
                )}
                <button
                  className="h-9 w-full rounded-lg bg-indigo-600 text-sm font-semibold text-white disabled:opacity-50"
                  disabled={Boolean(detailAction)}
                >
                  {detailAction === "status" ? "Updating…" : "Update status"}
                </button>
              </form>
            )}
          </div>
          {message && (
            <p
              className={`mt-4 text-sm ${message.includes("successfully") ? "text-emerald-700" : "text-red-700"}`}
              role={message.includes("successfully") ? "status" : "alert"}
            >
              {message}
            </p>
          )}
        </section>
      );
    return (
      <TicketDetail
        workspaceId={workspaceId}
        role={role}
        ticket={selected.ticket}
        activities={selected.activities}
        controls={controls}
        conversation={
          <Conversation
            workspaceId={workspaceId}
            ticketId={selected.ticket.id}
            role={role}
            status={selected.ticket.status}
            onStatusChange={(status) =>
              setSelected((current) =>
                current
                  ? {
                      ...current,
                      ticket: { ...current.ticket, status },
                    }
                  : current,
              )
            }
          />
        }
        feedback={
          role === "customer" ? (
            <CustomerFeedback
              workspaceId={workspaceId}
              ticketId={selected.ticket.id}
              status={selected.ticket.status}
              feedback={selected.feedback ?? null}
              onSubmitted={(feedback) =>
                setSelected((current) =>
                  current ? { ...current, feedback } : current,
                )
              }
            />
          ) : selected.feedback ? (
            <FeedbackCard feedback={selected.feedback} />
          ) : undefined
        }
      />
    );
  }

  return (
    <div className="mt-8 space-y-8">
      {view === "tickets" && (
        <TicketQueue
          workspaceId={workspaceId}
          role={role}
          tickets={tickets}
          categories={categories}
          agents={agents}
          filters={filters}
          onFiltersChange={setFilters}
          onApply={() => {
            setPage(1);
            setAppliedFilters(filters);
            refresh();
          }}
          onClear={() => {
            setFilters(emptyFilters);
            setAppliedFilters(emptyFilters);
            setPage(1);
            refresh();
          }}
          loading={loading}
          error={listError}
          page={page}
          pages={pages}
          total={total}
          onPageChange={(nextPage) => {
            setLoading(true);
            setListError("");
            setPage(nextPage);
          }}
        />
      )}
      {(view === "create-ticket" || (view === "tickets" && role === "admin")) &&
        (role === "admin" || role === "customer") && (
          <div>
            <TicketCreateForm
              workspaceId={workspaceId}
              role={role}
              categories={activeCategories}
              customers={customers}
              submitting={submitting}
              message={message}
              onSubmit={createTicket}
            />
          </div>
        )}
      {view === "ticket-categories" && role === "admin" && (
        <CategoryAdmin
          categories={categories}
          onChanged={refresh}
          workspaceId={workspaceId}
        />
      )}
      {selected && (
        <section className="rounded-xl border bg-white p-5">
          <h2 className="text-lg font-semibold">
            #{selected.ticket.ticketNumber} {selected.ticket.subject}
          </h2>
          <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700">
            {selected.ticket.description}
          </p>
          <p className="mt-3 text-sm">
            {selected.ticket.status} · {selected.ticket.priority} ·{" "}
            {selected.ticket.category.name}
          </p>
          {selected.ticket.sla && (
            <div className="mt-4 rounded-lg border bg-slate-50 p-3 text-sm">
              <strong>SLA: {selected.ticket.sla.classification}</strong>
              {selected.ticket.sla.classification === "Tracked" && (
                <p className="mt-1 text-slate-600">
                  First response: {selected.ticket.sla.firstResponse?.status} ·{" "}
                  {selected.ticket.sla.firstResponse?.warning
                    ? "Warning · "
                    : ""}
                  {selected.ticket.sla.firstResponse?.deadline
                    ? new Date(
                        selected.ticket.sla.firstResponse.deadline,
                      ).toLocaleString()
                    : "—"}
                  <br />
                  Resolution: {selected.ticket.sla.resolution?.status} ·{" "}
                  {selected.ticket.sla.resolution?.warning ? "Warning · " : ""}
                  {selected.ticket.sla.resolution?.deadline
                    ? new Date(
                        selected.ticket.sla.resolution.deadline,
                      ).toLocaleString()
                    : "—"}
                </p>
              )}
            </div>
          )}
          {role === "admin" && (
            <form
              className="mt-4 flex gap-2"
              onSubmit={(event) =>
                submit(
                  event,
                  `/workspaces/${workspaceId}/tickets/${selected.ticket.id}/assignment`,
                  "PATCH",
                  () => openTicket(selected.ticket.id),
                )
              }
            >
              <select name="assigneeId" className="rounded-lg border px-3 py-2">
                <option value="">Unassigned</option>
                {agents.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.user.name}
                  </option>
                ))}
              </select>
              <button className="rounded-lg border px-3">
                Save assignment
              </button>
            </form>
          )}
          {role !== "customer" && (
            <form
              className="mt-3 flex gap-2"
              onSubmit={(event) =>
                submit(
                  event,
                  `/workspaces/${workspaceId}/tickets/${selected.ticket.id}/priority`,
                  "PATCH",
                  () => openTicket(selected.ticket.id),
                )
              }
            >
              <select
                name="priority"
                defaultValue={selected.ticket.priority}
                className="rounded-lg border px-3 py-2"
              >
                {["Low", "Medium", "High", "Urgent"].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
              <button className="rounded-lg border px-3">
                Update priority
              </button>
            </form>
          )}
          {availableTransitions.length > 0 && (
            <form
              className="mt-3 flex flex-wrap gap-2"
              onSubmit={(event) =>
                submit(
                  event,
                  `/workspaces/${workspaceId}/tickets/${selected.ticket.id}/status`,
                  "PATCH",
                  () => openTicket(selected.ticket.id),
                )
              }
            >
              <select name="status" className="rounded-lg border px-3 py-2">
                {availableTransitions.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
              {availableTransitions.includes("Pending") && (
                <input
                  name="reason"
                  className="rounded-lg border px-3 py-2"
                  placeholder="Pending reason"
                />
              )}
              <button className="rounded-lg border px-3">Update status</button>
            </form>
          )}
          <h3 className="mt-6 font-medium">Activity</h3>
          <ol className="mt-2 space-y-2 text-sm text-slate-600">
            {selected.activities.map((activity) => (
              <li key={activity._id}>
                {activity.type.replaceAll("_", " ")}
                {activity.reason ? ` — ${activity.reason}` : ""}
              </li>
            ))}
          </ol>
          <Conversation
            workspaceId={workspaceId}
            ticketId={selected.ticket.id}
            role={role}
            status={selected.ticket.status}
            onStatusChange={(status) =>
              setSelected((current) =>
                current
                  ? {
                      ...current,
                      ticket: { ...current.ticket, status },
                    }
                  : current,
              )
            }
          />
          {role === "customer" ? (
            <CustomerFeedback
              workspaceId={workspaceId}
              ticketId={selected.ticket.id}
              status={selected.ticket.status}
              feedback={selected.feedback ?? null}
              onSubmitted={(feedback) =>
                setSelected((current) =>
                  current ? { ...current, feedback } : current,
                )
              }
            />
          ) : selected.feedback ? (
            <FeedbackCard feedback={selected.feedback} />
          ) : null}
        </section>
      )}
      {message && selected && (
        <p
          role="status"
          className="rounded-lg bg-blue-50 p-3 text-sm text-blue-900"
        >
          {message}
        </p>
      )}
    </div>
  );
}
