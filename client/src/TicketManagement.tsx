import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { Badge } from "./ui";

export type TicketRole = "admin" | "agent" | "customer";
export type TicketCategory = {
  _id?: string;
  id?: string;
  name: string;
  isActive: boolean;
  ticketCount?: number;
};
export type TicketMember = {
  id: string;
  user: { name: string; email: string };
  role: TicketRole;
  status: string;
};
export type TicketListItem = {
  id: string;
  ticketNumber: number;
  subject: string;
  category: TicketCategory;
  priority: string;
  status: string;
  customer: { _id: string; userId: { name: string; email: string } };
  assignee?: {
    _id: string;
    userId: { name: string; email: string };
  } | null;
  createdAt: string;
  updatedAt?: string;
  sla?: {
    classification: "Tracked" | "Not tracked";
    firstResponse?: { status: string; warning: boolean };
    resolution?: { status: string; warning: boolean };
  };
};

export type TicketFilters = {
  search: string;
  status: string;
  priority: string;
  category: string;
  assignee: string;
  sort: "newest" | "oldest" | "priority-high" | "priority-low";
};

const control =
  "h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 shadow-sm transition focus:border-indigo-500";

function StatusBadge({ status }: { status: string }) {
  const tone =
    status === "Resolved" || status === "Closed"
      ? "success"
      : status === "Pending"
        ? "warning"
        : status === "In Progress"
          ? "primary"
          : "neutral";
  return <Badge tone={tone}>{status}</Badge>;
}

function PriorityBadge({ priority }: { priority: string }) {
  const tone =
    priority === "Urgent"
      ? "danger"
      : priority === "High"
        ? "warning"
        : priority === "Medium"
          ? "primary"
          : "neutral";
  return <Badge tone={tone}>{priority}</Badge>;
}

function SlaIndicator({ ticket }: { ticket: TicketListItem }) {
  if (!ticket.sla) return null;
  const warning =
    ticket.sla.firstResponse?.warning || ticket.sla.resolution?.warning;
  return (
    <span
      className={`text-xs font-medium ${warning ? "text-amber-700" : "text-slate-500"}`}
    >
      {warning ? "SLA at risk" : ticket.sla.classification}
    </span>
  );
}

function formatDate(value?: string) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value));
}

export function TicketQueue({
  workspaceId,
  role,
  tickets,
  categories,
  agents,
  filters,
  onFiltersChange,
  onApply,
  onClear,
  loading,
  error,
  page,
  pages,
  total,
  onPageChange,
}: {
  workspaceId: string;
  role: TicketRole;
  tickets: TicketListItem[];
  categories: TicketCategory[];
  agents: TicketMember[];
  filters: TicketFilters;
  onFiltersChange: (filters: TicketFilters) => void;
  onApply: () => void;
  onClear: () => void;
  loading: boolean;
  error: string;
  page: number;
  pages: number;
  total: number;
  onPageChange: (page: number) => void;
}) {
  const title =
    role === "agent"
      ? "Assigned tickets"
      : role === "customer"
        ? "My tickets"
        : "All tickets";
  const description =
    role === "agent"
      ? "Prioritize and manage the tickets assigned to you."
      : role === "customer"
        ? "Track your support requests and their current progress."
        : "Monitor every support request across this workspace.";
  const hasFilters = Object.entries(filters).some(([key, value]) =>
    key === "sort" ? value !== "newest" : Boolean(value),
  );
  const update = (key: keyof TicketFilters, value: string) =>
    onFiltersChange({ ...filters, [key]: value } as TicketFilters);

  return (
    <section id="tickets" aria-labelledby="ticket-queue-title">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1
              id="ticket-queue-title"
              className="text-2xl font-semibold tracking-tight"
            >
              {title}
            </h1>
            {!loading && (
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                {total}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-600">{description}</p>
        </div>
        {(role === "admin" || role === "customer") && (
          <a
            href="#create-ticket"
            className="inline-flex h-10 items-center justify-center rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
          >
            Create ticket
          </a>
        )}
      </div>

      <div className="mt-6 rounded-xl border border-slate-200 bg-white shadow-sm">
        <form
          className="grid gap-3 border-b border-slate-200 p-4 sm:grid-cols-2 xl:grid-cols-[minmax(15rem,1fr)_repeat(4,minmax(8rem,auto))_auto]"
          onSubmit={(event) => {
            event.preventDefault();
            onApply();
          }}
        >
          <label className="text-xs font-semibold text-slate-700">
            Search tickets
            <input
              className={`${control} mt-1 w-full`}
              type="search"
              maxLength={100}
              value={filters.search}
              onChange={(event) => update("search", event.target.value)}
              placeholder="Number, subject, or description"
            />
          </label>
          <FilterSelect
            label="Status"
            value={filters.status}
            onChange={(value) => update("status", value)}
          >
            <option value="">All statuses</option>
            {["Open", "In Progress", "Pending", "Resolved", "Closed"].map(
              (value) => (
                <option key={value}>{value}</option>
              ),
            )}
          </FilterSelect>
          <FilterSelect
            label="Priority"
            value={filters.priority}
            onChange={(value) => update("priority", value)}
          >
            <option value="">All priorities</option>
            {["Low", "Medium", "High", "Urgent"].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </FilterSelect>
          <FilterSelect
            label="Category"
            value={filters.category}
            onChange={(value) => update("category", value)}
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
          </FilterSelect>
          {role === "admin" ? (
            <FilterSelect
              label="Assignee"
              value={filters.assignee}
              onChange={(value) => update("assignee", value)}
            >
              <option value="">All assignees</option>
              {agents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.user.name}
                </option>
              ))}
            </FilterSelect>
          ) : (
            <FilterSelect
              label="Sort"
              value={filters.sort}
              onChange={(value) => update("sort", value)}
            >
              <SortOptions />
            </FilterSelect>
          )}
          <div className="flex items-end gap-2 sm:col-span-2 xl:col-span-1">
            <button
              className="h-10 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700"
              type="submit"
            >
              Apply
            </button>
            {hasFilters && (
              <button
                className="h-10 px-2 text-sm font-semibold text-indigo-700 hover:text-indigo-900"
                type="button"
                onClick={onClear}
              >
                Clear
              </button>
            )}
          </div>
          {role === "admin" && (
            <div className="sm:col-span-2 xl:col-span-full xl:flex xl:justify-end">
              <label className="text-xs font-semibold text-slate-700">
                Sort
                <select
                  className={`${control} ml-2`}
                  value={filters.sort}
                  onChange={(event) => update("sort", event.target.value)}
                >
                  <SortOptions />
                </select>
              </label>
            </div>
          )}
        </form>

        {error && (
          <div
            className="m-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            role="alert"
          >
            {error}
          </div>
        )}
        {loading ? (
          <div
            className="space-y-3 p-5"
            aria-label="Loading tickets"
            role="status"
          >
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-14 animate-pulse rounded-lg bg-slate-100"
              />
            ))}
          </div>
        ) : tickets.length === 0 ? (
          <div className="px-5 py-14 text-center">
            <h2 className="font-semibold text-slate-900">
              {hasFilters ? "No matching tickets" : "No tickets yet"}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {hasFilters
                ? "Try clearing or adjusting your filters."
                : "New support requests will appear here."}
            </p>
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Ticket</th>
                    {role !== "customer" && (
                      <th className="px-4 py-3">Customer</th>
                    )}
                    {role === "admin" && (
                      <th className="px-4 py-3">Assignee</th>
                    )}
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Priority</th>
                    <th className="px-4 py-3">Status</th>
                    {role !== "customer" && <th className="px-4 py-3">SLA</th>}
                    <th className="px-4 py-3">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tickets.map((ticket) => (
                    <TicketTableRow
                      key={ticket.id}
                      ticket={ticket}
                      role={role}
                      workspaceId={workspaceId}
                    />
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-slate-100 lg:hidden">
              {tickets.map((ticket) => (
                <TicketCard
                  key={ticket.id}
                  ticket={ticket}
                  role={role}
                  workspaceId={workspaceId}
                />
              ))}
            </ul>
          </>
        )}
        <div className="flex flex-col gap-3 border-t border-slate-200 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <span className="text-slate-500">
            Page {page} of {pages}
            {total ? ` · ${total} tickets` : ""}
          </span>
          <div className="flex gap-2">
            <button
              className="h-9 rounded-lg border border-slate-300 px-3 font-medium disabled:cursor-not-allowed disabled:opacity-40"
              disabled={loading || page <= 1}
              onClick={() => onPageChange(page - 1)}
            >
              Previous
            </button>
            <button
              className="h-9 rounded-lg border border-slate-300 px-3 font-medium disabled:cursor-not-allowed disabled:opacity-40"
              disabled={loading || page >= pages}
              onClick={() => onPageChange(page + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="text-xs font-semibold text-slate-700">
      {label}
      <select
        className={`${control} mt-1 w-full`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {children}
      </select>
    </label>
  );
}

function SortOptions() {
  return (
    <>
      <option value="newest">Newest first</option>
      <option value="oldest">Oldest first</option>
      <option value="priority-high">Highest priority</option>
      <option value="priority-low">Lowest priority</option>
    </>
  );
}

function TicketTableRow({
  ticket,
  role,
  workspaceId,
}: {
  ticket: TicketListItem;
  role: TicketRole;
  workspaceId: string;
}) {
  return (
    <tr className="group hover:bg-slate-50">
      <td className="px-4 py-3">
        <Link
          className="block font-semibold text-slate-900 group-hover:text-indigo-700"
          to={`/workspaces/${workspaceId}/tickets/${ticket.id}`}
        >
          <span className="block text-xs font-medium text-slate-500">
            #{ticket.ticketNumber}
          </span>
          {ticket.subject}
        </Link>
      </td>
      {role !== "customer" && (
        <td className="px-4 py-3 text-slate-600">
          {ticket.customer.userId.name}
        </td>
      )}
      {role === "admin" && (
        <td className="px-4 py-3 text-slate-600">
          {ticket.assignee?.userId.name ?? "Unassigned"}
        </td>
      )}
      <td className="px-4 py-3 text-slate-600">{ticket.category.name}</td>
      <td className="px-4 py-3">
        <PriorityBadge priority={ticket.priority} />
      </td>
      <td className="px-4 py-3">
        <StatusBadge status={ticket.status} />
      </td>
      {role !== "customer" && (
        <td className="px-4 py-3">
          <SlaIndicator ticket={ticket} />
        </td>
      )}
      <td className="whitespace-nowrap px-4 py-3 text-slate-500">
        {formatDate(ticket.updatedAt ?? ticket.createdAt)}
      </td>
    </tr>
  );
}

function TicketCard({
  ticket,
  role,
  workspaceId,
}: {
  ticket: TicketListItem;
  role: TicketRole;
  workspaceId: string;
}) {
  return (
    <li>
      <Link
        className="block p-4 transition hover:bg-slate-50"
        to={`/workspaces/${workspaceId}/tickets/${ticket.id}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="text-xs font-semibold text-slate-500">
              #{ticket.ticketNumber}
            </span>
            <h2 className="truncate font-semibold text-slate-900">
              {ticket.subject}
            </h2>
          </div>
          <StatusBadge status={ticket.status} />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <PriorityBadge priority={ticket.priority} />
          <span className="text-xs text-slate-500">{ticket.category.name}</span>
          {role !== "customer" && <SlaIndicator ticket={ticket} />}
        </div>
        <div className="mt-3 flex flex-wrap justify-between gap-2 text-xs text-slate-500">
          <span>
            {role === "admin"
              ? `Assigned to ${ticket.assignee?.userId.name ?? "no one"}`
              : role === "agent"
                ? ticket.customer.userId.name
                : "Your request"}
          </span>
          <span>
            Updated {formatDate(ticket.updatedAt ?? ticket.createdAt)}
          </span>
        </div>
      </Link>
    </li>
  );
}

export function TicketCreateForm({
  workspaceId,
  role,
  categories,
  customers,
  submitting,
  message,
  onSubmit,
}: {
  workspaceId: string;
  role: "admin" | "customer";
  categories: TicketCategory[];
  customers: TicketMember[];
  submitting: boolean;
  message: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const hasCategories = categories.length > 0;
  return (
    <section
      id="create-ticket"
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
      aria-labelledby="create-ticket-title"
    >
      <div className="max-w-2xl">
        <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
          New request
        </p>
        <h2 id="create-ticket-title" className="mt-1 text-xl font-semibold">
          Create a ticket
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Provide enough context for the support team to understand and route
          the request. You can also check the{" "}
          <Link
            className="font-medium text-indigo-700 hover:underline"
            to={`/workspaces/${workspaceId}/knowledge-base`}
          >
            Knowledge Base
          </Link>
          .
        </p>
      </div>
      <form className="mt-6 grid max-w-2xl gap-5" onSubmit={onSubmit}>
        <Field
          id="ticket-subject"
          label="Subject"
          hint="Summarize the issue in 3–200 characters."
        >
          <input
            id="ticket-subject"
            className={`${control} w-full`}
            name="subject"
            required
            minLength={3}
            maxLength={200}
            placeholder="Brief summary of the issue"
          />
        </Field>
        <Field
          id="ticket-description"
          label="Description"
          hint="Include relevant steps, expected behavior, and impact."
        >
          <textarea
            id="ticket-description"
            className="min-h-32 w-full rounded-lg border border-slate-300 p-3 text-sm shadow-sm focus:border-indigo-500"
            name="description"
            required
            minLength={10}
            maxLength={10000}
            placeholder="Describe what happened and what you need help with"
          />
        </Field>
        <div
          className={`grid gap-5 ${role === "admin" ? "sm:grid-cols-2" : ""}`}
        >
          <Field id="ticket-category" label="Category">
            <select
              id="ticket-category"
              className={`${control} w-full`}
              name="categoryId"
              required
              disabled={!hasCategories}
              defaultValue=""
            >
              <option value="" disabled>
                Select a category
              </option>
              {categories.map((category) => (
                <option
                  key={category.id ?? category._id}
                  value={category.id ?? category._id}
                >
                  {category.name}
                </option>
              ))}
            </select>
            {!hasCategories && (
              <p className="mt-2 text-sm text-amber-700" role="status">
                No active ticket categories are available. Ask a workspace Admin
                to create or activate one before submitting a ticket.
              </p>
            )}
          </Field>
          {role === "admin" && (
            <Field id="ticket-customer" label="Customer">
              <select
                id="ticket-customer"
                className={`${control} w-full`}
                name="customerId"
                required
                defaultValue=""
              >
                <option value="" disabled>
                  Select a customer
                </option>
                {customers.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.user.name} ({customer.user.email})
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>
        <div className="flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-sm text-slate-500">
            Tickets start as Open with Medium priority.
          </span>
          <button
            className="h-10 rounded-lg bg-indigo-600 px-5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-wait disabled:opacity-60"
            disabled={submitting || !hasCategories}
          >
            {submitting ? "Creating…" : "Create ticket"}
          </button>
        </div>
        {message && (
          <p
            className={`text-sm ${message === "Ticket created successfully." ? "text-emerald-700" : "text-red-700"}`}
            role={
              message === "Ticket created successfully." ? "status" : "alert"
            }
          >
            {message}
          </p>
        )}
      </form>
    </section>
  );
}

function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-slate-800">
        {label}
      </label>
      {children}
      {hint && (
        <span className="text-xs font-normal text-slate-500">{hint}</span>
      )}
    </div>
  );
}
