import { type FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "./api";
import { Conversation } from "./Conversation";
import { realtime } from "./realtime";
import {
  CustomerFeedback,
  FeedbackCard,
  type TicketFeedback,
} from "./Feedback";

type Role = "admin" | "agent" | "customer";
type Category = { _id?: string; id?: string; name: string; isActive: boolean };
type Member = {
  id: string;
  user: { name: string; email: string };
  role: Role;
  status: string;
};
type Ticket = {
  id: string;
  ticketNumber: number;
  subject: string;
  description: string;
  category: Category;
  priority: string;
  status: string;
  customer: { _id: string; userId: { name: string; email: string } };
  assignee: { _id: string; userId: { name: string; email: string } } | null;
  createdAt: string;
  sla?: {
    classification: "Tracked" | "Not tracked";
    firstResponse?: {
      status: string;
      deadline: string;
      remainingMs: number;
      warning: boolean;
    };
    resolution?: {
      status: string;
      deadline: string;
      remainingMs: number;
      warning: boolean;
    };
  };
};
type Activity = {
  _id: string;
  type: string;
  fromValue: unknown;
  toValue: unknown;
  reason?: string;
  createdAt: string;
};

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
}: {
  workspaceId: string;
  role: Role;
  initialTicketId?: string;
}) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [selected, setSelected] = useState<{
    ticket: Ticket;
    activities: Activity[];
    feedback?: TicketFeedback | null;
  }>();
  const [message, setMessage] = useState("");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [search, setSearch] = useState("");

  async function refresh() {
    try {
      const [categoryResult, ticketResult] = await Promise.all([
        api<{ categories: Category[] }>(
          `/workspaces/${workspaceId}/categories`,
        ),
        api<{ tickets: Ticket[]; pagination: { pages: number } }>(
          `/workspaces/${workspaceId}/tickets?page=${page}&limit=10&search=${encodeURIComponent(search)}`,
        ),
      ]);
      setCategories(categoryResult.categories);
      setTickets(ticketResult.tickets);
      setPages(Math.max(1, ticketResult.pagination.pages));
      if (role === "admin")
        setMembers(
          (
            await api<{ members: Member[] }>(
              `/workspaces/${workspaceId}/members`,
            )
          ).members,
        );
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Unable to load workspace.",
      );
    }
  }

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [categoryResult, ticketResult] = await Promise.all([
          api<{ categories: Category[] }>(
            `/workspaces/${workspaceId}/categories`,
          ),
          api<{ tickets: Ticket[]; pagination: { pages: number } }>(
            `/workspaces/${workspaceId}/tickets?page=${page}&limit=10`,
          ),
        ]);
        if (!active) return;
        setCategories(categoryResult.categories);
        setTickets(ticketResult.tickets);
        setPages(Math.max(1, ticketResult.pagination.pages));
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
    void load();
    return () => {
      active = false;
    };
  }, [workspaceId, page, role]);

  useEffect(() => {
    if (!initialTicketId) return;
    const timer = window.setTimeout(() => {
      void api<{
        ticket: Ticket;
        activities: Activity[];
      }>(`/workspaces/${workspaceId}/tickets/${initialTicketId}`)
        .then(setSelected)
        .catch((error: unknown) =>
          setMessage(
            error instanceof Error ? error.message : "Unable to open ticket.",
          ),
        );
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
      const values = Object.fromEntries(new FormData(event.currentTarget));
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

  return (
    <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_1.5fr]">
      <div className="space-y-6">
        {role === "admin" && (
          <section className="rounded-xl border bg-white p-5">
            <h2 className="font-semibold">Categories</h2>
            <form
              className="mt-4 flex gap-2"
              onSubmit={(event) =>
                submit(event, `/workspaces/${workspaceId}/categories`, "POST")
              }
            >
              <input
                name="name"
                required
                className="min-w-0 flex-1 rounded-lg border px-3 py-2"
                placeholder="Category name"
              />
              <button className="rounded-lg bg-blue-700 px-3 py-2 text-white">
                Add
              </button>
            </form>
            <ul className="mt-3 space-y-2">
              {categories.map((category) => {
                const id = category.id ?? category._id;
                return (
                  <li
                    key={id}
                    className="flex items-center justify-between text-sm"
                  >
                    <span>
                      {category.name} ·{" "}
                      {category.isActive ? "Active" : "Inactive"}
                    </span>
                    <button
                      className="text-blue-700"
                      onClick={() =>
                        void api(
                          `/workspaces/${workspaceId}/categories/${id}`,
                          {
                            method: "PATCH",
                            body: JSON.stringify({
                              isActive: !category.isActive,
                            }),
                          },
                        ).then(refresh)
                      }
                    >
                      Toggle
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {(role === "admin" || role === "customer") && (
          <section className="rounded-xl border bg-white p-5">
            <h2 className="font-semibold">Create ticket</h2>
            <p className="mt-2 text-sm text-slate-600">
              You may find an answer in the{" "}
              <Link
                className="text-blue-700 underline"
                to={`/workspaces/${workspaceId}/knowledge-base`}
              >
                Knowledge Base
              </Link>
              .
            </p>
            <form
              className="mt-4 space-y-3"
              onSubmit={(event) =>
                submit(event, `/workspaces/${workspaceId}/tickets`, "POST")
              }
            >
              <input
                name="subject"
                required
                minLength={3}
                className="w-full rounded-lg border px-3 py-2"
                placeholder="Subject"
              />
              <textarea
                name="description"
                required
                minLength={10}
                className="w-full rounded-lg border px-3 py-2"
                placeholder="Describe the issue"
              />
              <select
                name="categoryId"
                required
                className="w-full rounded-lg border px-3 py-2"
              >
                <option value="">Select category</option>
                {activeCategories.map((category) => (
                  <option
                    key={category.id ?? category._id}
                    value={category.id ?? category._id}
                  >
                    {category.name}
                  </option>
                ))}
              </select>
              {role === "admin" && (
                <select
                  name="customerId"
                  required
                  className="w-full rounded-lg border px-3 py-2"
                >
                  <option value="">Select customer</option>
                  {customers.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.user.name} ({member.user.email})
                    </option>
                  ))}
                </select>
              )}
              <button className="rounded-lg bg-blue-700 px-4 py-2 text-white">
                Create ticket
              </button>
            </form>
          </section>
        )}
      </div>
      <div className="space-y-6">
        <section className="rounded-xl border bg-white p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">
              {role === "agent"
                ? "Assigned tickets"
                : role === "customer"
                  ? "My tickets"
                  : "All tickets"}
            </h2>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                setPage(1);
                void refresh();
              }}
            >
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="w-40 rounded-lg border px-3 py-2 text-sm"
                placeholder="Search"
              />
            </form>
          </div>
          {tickets.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">No tickets found.</p>
          ) : (
            <ul className="mt-4 divide-y">
              {tickets.map((ticket) => (
                <li key={ticket.id}>
                  <button
                    onClick={() => void openTicket(ticket.id)}
                    className="w-full py-3 text-left"
                  >
                    <span className="font-medium">
                      #{ticket.ticketNumber} {ticket.subject}
                    </span>
                    <span className="block text-sm text-slate-500">
                      {ticket.status} · {ticket.priority}
                      {ticket.sla ? ` · SLA: ${ticket.sla.classification}` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 flex justify-between text-sm">
            <button
              disabled={page <= 1}
              onClick={() => setPage((value) => value - 1)}
            >
              Previous
            </button>
            <span>
              {page} / {pages}
            </span>
            <button
              disabled={page >= pages}
              onClick={() => setPage((value) => value + 1)}
            >
              Next
            </button>
          </div>
        </section>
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
                    First response: {selected.ticket.sla.firstResponse?.status}{" "}
                    ·{" "}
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
                    {selected.ticket.sla.resolution?.warning
                      ? "Warning · "
                      : ""}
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
                <select
                  name="assigneeId"
                  className="rounded-lg border px-3 py-2"
                >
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
                <button className="rounded-lg border px-3">
                  Update status
                </button>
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
        {message && (
          <p
            role="status"
            className="rounded-lg bg-blue-50 p-3 text-sm text-blue-900"
          >
            {message}
          </p>
        )}
      </div>
    </div>
  );
}
