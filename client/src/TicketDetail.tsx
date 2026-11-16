import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Badge } from "./ui";
import type { TicketListItem, TicketRole } from "./TicketManagement";

export type TicketActivity = {
  _id: string;
  type: string;
  fromValue: unknown;
  toValue: unknown;
  reason?: string;
  createdAt: string;
};

export type DetailedTicket = TicketListItem & {
  description: string;
  sla?: {
    classification: "Tracked" | "Not tracked";
    policyId?: string;
    policyVersion?: number;
    priority?: string;
    firstResponse?: {
      targetMinutes?: number;
      status: string;
      deadline: string;
      completedAt?: string | null;
      remainingMs: number;
      warning: boolean;
    };
    resolution?: {
      targetMinutes?: number;
      status: string;
      deadline: string;
      completedAt?: string | null;
      pausedAt?: string | null;
      remainingMs: number;
      warning: boolean;
    };
  };
};

const statusTone = (status: string) =>
  status === "Resolved" || status === "Closed"
    ? "success"
    : status === "Pending"
      ? "warning"
      : status === "In Progress"
        ? "primary"
        : "neutral";

const priorityTone = (priority: string) =>
  priority === "Urgent"
    ? "danger"
    : priority === "High"
      ? "warning"
      : priority === "Medium"
        ? "primary"
        : "neutral";

function date(value?: string) {
  return value
    ? new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(value))
    : "—";
}

function deadlineLabel(value?: {
  status: string;
  deadline: string;
  completedAt?: string | null;
  remainingMs: number;
  warning: boolean;
}) {
  if (!value) return "Not available";
  if (value.completedAt) return `${value.status} · ${date(value.completedAt)}`;
  if (value.status === "Breached") return `Breached · ${date(value.deadline)}`;
  if (value.status === "Paused") return `Paused · ${date(value.deadline)}`;
  if (value.status !== "Pending") return value.status;
  return `${value.warning ? "At risk" : "On track"} · ${date(value.deadline)}`;
}

function targetLabel(minutes?: number) {
  if (!minutes) return "—";
  if (minutes % 1_440 === 0) return `${minutes / 1_440} days`;
  if (minutes % 60 === 0) return `${minutes / 60} hours`;
  return `${minutes} minutes`;
}

export function TicketDetail({
  workspaceId,
  role,
  ticket,
  activities,
  controls,
  conversation,
  feedback,
}: {
  workspaceId: string;
  role: TicketRole;
  ticket: DetailedTicket;
  activities: TicketActivity[];
  controls?: ReactNode;
  conversation: ReactNode;
  feedback?: ReactNode;
}) {
  return (
    <div className="mt-8 space-y-6">
      <header className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <Link
          className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-700 hover:text-indigo-900"
          to={`/workspaces/${workspaceId}#tickets`}
        >
          <span aria-hidden="true">←</span> Back to tickets
        </Link>
        <div className="mt-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-500">
              Ticket #{ticket.ticketNumber}
            </p>
            <h1 className="mt-1 break-words text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
              {ticket.subject}
            </h1>
            <div className="mt-3 flex flex-wrap gap-2">
              <Badge tone={statusTone(ticket.status)}>{ticket.status}</Badge>
              <Badge tone={priorityTone(ticket.priority)}>
                {ticket.priority} priority
              </Badge>
              <Badge>{ticket.category.name}</Badge>
            </div>
          </div>
          <dl className="grid shrink-0 grid-cols-2 gap-x-8 gap-y-3 text-sm lg:min-w-80">
            <Metadata label="Created" value={date(ticket.createdAt)} />
            <Metadata
              label="Last updated"
              value={date(ticket.updatedAt ?? ticket.createdAt)}
            />
            <Metadata label="Customer" value={ticket.customer.userId.name} />
            {role !== "customer" && (
              <Metadata
                label="Assignee"
                value={ticket.assignee?.userId.name ?? "Unassigned"}
              />
            )}
          </dl>
        </div>
        <div className="mt-6 border-t border-slate-200 pt-5">
          <h2 className="text-sm font-semibold text-slate-900">Description</h2>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">
            {ticket.description}
          </p>
        </div>
      </header>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <main className="min-w-0 space-y-6">{conversation}</main>
        <aside className="space-y-5">
          {role !== "customer" && ticket.sla && (
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="font-semibold">SLA summary</h2>
              <p className="mt-1 text-xs font-medium text-slate-500">
                {ticket.sla.classification}
              </p>
              {ticket.sla.classification === "Tracked" && (
                <dl className="mt-4 space-y-4">
                  <Metadata
                    label="Policy snapshot"
                    value={`Version ${ticket.sla.policyVersion ?? "—"} · ${ticket.sla.priority ?? ticket.priority} priority`}
                  />
                  <Metadata
                    label="First response"
                    value={deadlineLabel(ticket.sla.firstResponse)}
                  />
                  <Metadata
                    label="Response target"
                    value={targetLabel(ticket.sla.firstResponse?.targetMinutes)}
                  />
                  <Metadata
                    label="Resolution"
                    value={deadlineLabel(ticket.sla.resolution)}
                  />
                  <Metadata
                    label="Resolution target"
                    value={targetLabel(ticket.sla.resolution?.targetMinutes)}
                  />
                </dl>
              )}
            </section>
          )}
          {controls}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold">Activity</h2>
            {activities.length ? (
              <ol className="mt-4 space-y-4 border-l border-slate-200 pl-4">
                {activities.map((activity) => (
                  <li className="relative text-sm" key={activity._id}>
                    <span className="absolute -left-[1.28rem] top-1.5 size-2 rounded-full bg-indigo-500 ring-4 ring-white" />
                    <p className="font-medium capitalize text-slate-800">
                      {activity.type.replaceAll("_", " ")}
                    </p>
                    {activity.reason && (
                      <p className="mt-0.5 break-words text-slate-600">
                        {activity.reason}
                      </p>
                    )}
                    <time className="mt-1 block text-xs text-slate-500">
                      {date(activity.createdAt)}
                    </time>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-3 text-sm text-slate-500">
                No recorded activity.
              </p>
            )}
          </section>
          {feedback}
        </aside>
      </div>
    </div>
  );
}

function Metadata({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </dt>
      <dd className="mt-1 break-words font-medium text-slate-800">{value}</dd>
    </div>
  );
}
