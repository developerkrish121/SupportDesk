import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { api } from "./api";
import { Badge } from "./ui";

type Target = { firstResponseMinutes: number; resolutionMinutes: number };
type Policy = {
  id: string;
  name: string;
  version: number;
  isActive: boolean;
  targets: Record<string, Target>;
  updatedAt: string;
};
type Report = {
  trackedTickets: number;
  firstResponseMet: number;
  firstResponseBreached: number;
  resolutionMet: number;
  resolutionBreached: number;
  firstResponseCompliancePercentage: number | null;
  resolutionCompliancePercentage: number | null;
};
const priorities = ["Low", "Medium", "High", "Urgent"] as const;
type StatusFilter = "all" | "active" | "inactive";

const duration = (minutes: number) =>
  minutes % 1_440 === 0
    ? `${minutes / 1_440}d`
    : minutes % 60 === 0
      ? `${minutes / 60}h`
      : `${minutes}m`;

export function SlaAdmin({ workspaceId }: { workspaceId: string }) {
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [report, setReport] = useState<Report>();
  const [editing, setEditing] = useState<Policy>();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const [policyResult, reportResult] = await Promise.all([
      api<{ policies: Policy[] }>(`/workspaces/${workspaceId}/sla-policies`),
      api<{ report: Report }>(`/workspaces/${workspaceId}/sla-policies/report`),
    ]);
    setPolicies(policyResult.policies);
    setReport(reportResult.report);
  }, [workspaceId]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      void load()
        .catch((cause) => {
          if (active)
            setError(
              cause instanceof Error
                ? cause.message
                : "Unable to load SLA settings.",
            );
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [load]);

  const visiblePolicies = useMemo(() => {
    const query = search.trim().toLowerCase();
    return policies.filter(
      (policy) =>
        (!query || policy.name.toLowerCase().includes(query)) &&
        (status === "all" ||
          (status === "active" ? policy.isActive : !policy.isActive)),
    );
  }, [policies, search, status]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const targets = Object.fromEntries(
      priorities.map((priority) => [
        priority,
        {
          firstResponseMinutes: Number(values.get(`${priority}-first`)),
          resolutionMinutes: Number(values.get(`${priority}-resolution`)),
        },
      ]),
    );
    setBusy("save");
    setError("");
    setMessage("");
    try {
      await api(
        `/workspaces/${workspaceId}/sla-policies${editing ? `/${editing.id}` : ""}`,
        {
          method: editing ? "PATCH" : "POST",
          body: JSON.stringify({ name: values.get("name"), targets }),
        },
      );
      const wasEditing = Boolean(editing);
      setEditing(undefined);
      form.reset();
      await load();
      setMessage(
        wasEditing
          ? "A new policy version was created."
          : "SLA policy created.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Unable to save SLA policy.",
      );
    } finally {
      setBusy("");
    }
  }

  async function setActive(policy: Policy, isActive: boolean) {
    setBusy(policy.id);
    setError("");
    setMessage("");
    try {
      await api(`/workspaces/${workspaceId}/sla-policies/${policy.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive }),
      });
      await load();
      setMessage(
        isActive ? "SLA policy activated." : "SLA policy deactivated.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Unable to update SLA policy.",
      );
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <header className="border-b border-slate-200 px-5 py-5 sm:px-6">
        <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">
          Service standards
        </p>
        <h2 className="mt-1 text-xl font-bold tracking-tight text-slate-950">
          SLA policies
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Set response and resolution targets for each ticket priority.
        </p>
      </header>
      {report && <ReportSummary report={report} />}
      <div className="grid gap-3 border-y border-slate-200 bg-slate-50/60 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_10rem] sm:px-6">
        <label className="text-sm font-semibold text-slate-700">
          Search policies
          <input
            aria-label="Search policies"
            className="ui-focus mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 font-normal"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name"
            type="search"
            value={search}
          />
        </label>
        <label className="text-sm font-semibold text-slate-700">
          Status
          <select
            className="ui-focus mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 font-normal"
            onChange={(event) => setStatus(event.target.value as StatusFilter)}
            value={status}
          >
            <option value="all">All</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </label>
      </div>
      {error && (
        <p
          role="alert"
          className="mx-5 mt-5 rounded-lg bg-red-50 p-3 text-sm text-red-700 sm:mx-6"
        >
          {error}
        </p>
      )}
      {message && (
        <p
          role="status"
          className="mx-5 mt-5 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700 sm:mx-6"
        >
          {message}
        </p>
      )}
      {loading ? (
        <div aria-label="Loading SLA policies" className="space-y-3 p-6">
          <div className="h-20 animate-pulse rounded-xl bg-slate-100" />
          <div className="h-20 animate-pulse rounded-xl bg-slate-100" />
        </div>
      ) : visiblePolicies.length ? (
        <ul className="divide-y divide-slate-200">
          {visiblePolicies.map((policy) => (
            <li className="p-5 sm:px-6" key={policy.id}>
              <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="break-words font-semibold text-slate-950">
                      {policy.name}
                    </h3>
                    <Badge tone={policy.isActive ? "success" : "neutral"}>
                      {policy.isActive ? "Active" : "Inactive"}
                    </Badge>
                    <Badge>Version {policy.version}</Badge>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {priorities.map((priority) => (
                      <div
                        className="rounded-lg bg-slate-50 px-3 py-2 text-xs"
                        key={priority}
                      >
                        <p className="font-bold text-slate-700">{priority}</p>
                        <p className="mt-1 text-slate-500">
                          Response{" "}
                          {duration(
                            policy.targets[priority]!.firstResponseMinutes,
                          )}
                        </p>
                        <p className="text-slate-500">
                          Resolve{" "}
                          {duration(
                            policy.targets[priority]!.resolutionMinutes,
                          )}
                        </p>
                      </div>
                    ))}
                  </div>
                  <p className="mt-3 text-xs text-slate-400">
                    Updated{" "}
                    {new Intl.DateTimeFormat(undefined, {
                      dateStyle: "medium",
                    }).format(new Date(policy.updatedAt))}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <button
                    className="ui-focus min-h-10 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                    onClick={() => setEditing(policy)}
                    type="button"
                  >
                    Edit as new version
                  </button>
                  <button
                    className="ui-focus min-h-10 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    disabled={busy === policy.id}
                    onClick={() => void setActive(policy, !policy.isActive)}
                    type="button"
                  >
                    {policy.isActive ? "Deactivate" : "Activate"}
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="p-10 text-center">
          <p className="font-semibold text-slate-800">No SLA policies found</p>
          <p className="mt-1 text-sm text-slate-500">
            Create a policy or adjust the filters.
          </p>
        </div>
      )}
      <form
        key={editing?.id ?? "new"}
        onSubmit={save}
        className="border-t border-slate-200 bg-slate-50/60 p-5 sm:p-6"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h3 className="font-semibold text-slate-950">
              {editing
                ? `Create version ${editing.version + 1}`
                : "Create SLA policy"}
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Targets use elapsed calendar minutes. Existing ticket snapshots
              remain unchanged.
            </p>
          </div>
          {editing && (
            <button
              className="ui-focus text-sm font-semibold text-slate-600"
              onClick={() => setEditing(undefined)}
              type="button"
            >
              Cancel editing
            </button>
          )}
        </div>
        <label className="mt-5 block max-w-xl text-sm font-semibold text-slate-700">
          Policy name
          <input
            className="ui-focus mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 font-normal"
            defaultValue={editing?.name}
            maxLength={100}
            minLength={2}
            name="name"
            required
          />
        </label>
        <div className="mt-5 grid gap-3 md:grid-cols-2">
          {priorities.map((priority) => (
            <fieldset
              className="rounded-xl border border-slate-200 bg-white p-4"
              key={priority}
            >
              <legend className="px-1 text-sm font-bold text-slate-800">
                {priority} priority
              </legend>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <TargetInput
                  defaultValue={
                    editing?.targets[priority]?.firstResponseMinutes
                  }
                  label="First response (minutes)"
                  name={`${priority}-first`}
                />
                <TargetInput
                  defaultValue={editing?.targets[priority]?.resolutionMinutes}
                  label="Resolution (minutes)"
                  name={`${priority}-resolution`}
                />
              </div>
            </fieldset>
          ))}
        </div>
        <button
          className="ui-focus mt-5 min-h-11 rounded-lg bg-indigo-600 px-5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          disabled={busy === "save"}
        >
          {busy === "save"
            ? "Saving…"
            : editing
              ? "Create new version"
              : "Create policy"}
        </button>
      </form>
    </section>
  );
}

function TargetInput({
  defaultValue,
  label,
  name,
}: {
  defaultValue?: number;
  label: string;
  name: string;
}) {
  return (
    <label className="text-xs font-semibold text-slate-600">
      {label}
      <input
        className="ui-focus mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm font-normal"
        defaultValue={defaultValue}
        max="525600"
        min="1"
        name={name}
        required
        type="number"
      />
    </label>
  );
}
function ReportSummary({ report }: { report: Report }) {
  const metric = (value: number | null) =>
    value === null ? "—" : `${value.toFixed(1)}%`;
  return (
    <dl className="grid gap-px bg-slate-200 sm:grid-cols-3">
      <div className="bg-white px-5 py-4 sm:px-6">
        <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Tracked tickets
        </dt>
        <dd className="mt-1 text-2xl font-bold text-slate-950">
          {report.trackedTickets}
        </dd>
      </div>
      <div className="bg-white px-5 py-4 sm:px-6">
        <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          First response compliance
        </dt>
        <dd className="mt-1 text-2xl font-bold text-slate-950">
          {metric(report.firstResponseCompliancePercentage)}
        </dd>
        <p className="text-xs text-slate-500">
          {report.firstResponseMet} met · {report.firstResponseBreached}{" "}
          breached
        </p>
      </div>
      <div className="bg-white px-5 py-4 sm:px-6">
        <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Resolution compliance
        </dt>
        <dd className="mt-1 text-2xl font-bold text-slate-950">
          {metric(report.resolutionCompliancePercentage)}
        </dd>
        <p className="text-xs text-slate-500">
          {report.resolutionMet} met · {report.resolutionBreached} breached
        </p>
      </div>
    </dl>
  );
}
