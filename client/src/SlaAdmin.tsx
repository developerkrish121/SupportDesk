import { type FormEvent, useCallback, useEffect, useState } from "react";
import { api } from "./api";

type Target = { firstResponseMinutes: number; resolutionMinutes: number };
type Policy = {
  id: string;
  name: string;
  version: number;
  isActive: boolean;
  targets: Record<string, Target>;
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
const priorities = ["Low", "Medium", "High", "Urgent"];

export function SlaAdmin({ workspaceId }: { workspaceId: string }) {
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [report, setReport] = useState<Report>();
  const [editing, setEditing] = useState<Policy>();
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const [policyResult, reportResult] = await Promise.all([
      api<{ policies: Policy[] }>(`/workspaces/${workspaceId}/sla-policies`),
      api<{ report: Report }>(`/workspaces/${workspaceId}/sla-policies/report`),
    ]);
    setPolicies(policyResult.policies);
    setReport(reportResult.report);
  }, [workspaceId]);
  useEffect(() => {
    const timer = window.setTimeout(
      () => void load().catch(() => setMessage("Unable to load SLA settings.")),
      0,
    );
    return () => window.clearTimeout(timer);
  }, [load]);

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
    try {
      await api(
        `/workspaces/${workspaceId}/sla-policies${editing ? `/${editing.id}` : ""}`,
        {
          method: editing ? "PATCH" : "POST",
          body: JSON.stringify({ name: values.get("name"), targets }),
        },
      );
      setEditing(undefined);
      form.reset();
      await load();
      setMessage("SLA policy saved.");
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Unable to save SLA policy.",
      );
    }
  }

  async function setActive(policy: Policy, isActive: boolean) {
    await api(`/workspaces/${workspaceId}/sla-policies/${policy.id}`, {
      method: "PATCH",
      body: JSON.stringify({ isActive }),
    });
    await load();
  }

  return (
    <section className="mt-8 rounded-xl border bg-white p-5">
      <h2 className="font-semibold">SLA policies</h2>
      <ul className="mt-3 divide-y text-sm">
        {policies.map((policy) => (
          <li
            key={policy.id}
            className="flex items-center justify-between py-2"
          >
            <span>
              {policy.name} · v{policy.version} ·{" "}
              {policy.isActive ? "Active" : "Inactive"}
            </span>
            <span className="flex gap-3">
              <button
                className="text-blue-700"
                onClick={() => setEditing(policy)}
              >
                Edit as new version
              </button>
              <button
                className="text-blue-700"
                onClick={() => void setActive(policy, !policy.isActive)}
              >
                {policy.isActive ? "Deactivate" : "Activate"}
              </button>
            </span>
          </li>
        ))}
      </ul>
      <form
        key={editing?.id ?? "new"}
        onSubmit={save}
        className="mt-5 space-y-3"
      >
        <input
          name="name"
          required
          minLength={2}
          defaultValue={editing?.name}
          placeholder="Policy name"
          className="rounded-lg border px-3 py-2"
        />
        <div className="grid gap-2 md:grid-cols-2">
          {priorities.map((priority) => (
            <fieldset key={priority} className="rounded-lg border p-3">
              <legend className="px-1 text-sm font-medium">{priority}</legend>
              <input
                name={`${priority}-first`}
                type="number"
                min="1"
                max="525600"
                required
                defaultValue={editing?.targets[priority]?.firstResponseMinutes}
                placeholder="First response minutes"
                className="mr-2 w-44 rounded border px-2 py-1"
              />
              <input
                name={`${priority}-resolution`}
                type="number"
                min="1"
                max="525600"
                required
                defaultValue={editing?.targets[priority]?.resolutionMinutes}
                placeholder="Resolution minutes"
                className="w-44 rounded border px-2 py-1"
              />
            </fieldset>
          ))}
        </div>
        <button className="rounded-lg bg-blue-700 px-4 py-2 text-white">
          {editing ? "Create version" : "Create policy"}
        </button>
      </form>
      {report && (
        <div className="mt-5 text-sm text-slate-700">
          Tracked: {report.trackedTickets} · First response:{" "}
          {report.firstResponseMet} met / {report.firstResponseBreached}{" "}
          breached (
          {report.firstResponseCompliancePercentage?.toFixed(1) ?? "—"}%) ·
          Resolution: {report.resolutionMet} met / {report.resolutionBreached}{" "}
          breached ({report.resolutionCompliancePercentage?.toFixed(1) ?? "—"}%)
        </div>
      )}
      {message && (
        <p role="status" className="mt-3 text-sm">
          {message}
        </p>
      )}
    </section>
  );
}
