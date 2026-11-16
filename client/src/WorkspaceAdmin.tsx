import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { api } from "./api";
import { Badge } from "./ui";

type Member = {
  id: string;
  user: { _id: string; name: string; email: string };
  role: "admin" | "agent" | "customer";
  status: "active" | "deactivated";
  joinedAt: string;
};
type Invitation = {
  id: string;
  email: string;
  role: "agent";
  status: "pending" | "accepted" | "cancelled" | "expired";
  expiresAt: string;
  createdAt: string;
};
type InvitationMutationResult = {
  emailDelivery: "preview" | "provider";
};
type Workspace = {
  _id: string;
  name: string;
  slug: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  memberCount: number;
};

export function WorkspaceAdmin({
  workspaceId,
  currentUserId,
}: {
  workspaceId: string;
  currentUserId: string;
}) {
  const [workspace, setWorkspace] = useState<Workspace>();
  const [members, setMembers] = useState<Member[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [memberStatus, setMemberStatus] = useState("");
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const load = useCallback(async () => {
    const [details, memberResult, invitationResult] = await Promise.all([
      api<{ workspace: Workspace }>(
        `/workspaces/${workspaceId}/administration`,
      ),
      api<{ members: Member[] }>(`/workspaces/${workspaceId}/members`),
      api<{ invitations: Invitation[] }>(
        `/workspaces/${workspaceId}/invitations`,
      ),
    ]);
    setWorkspace(details.workspace);
    setMembers(memberResult.members);
    setInvitations(invitationResult.invitations);
  }, [workspaceId]);
  useEffect(() => {
    let active = true;
    const initialLoad = window.setTimeout(
      () =>
        void load().catch(
          (caught: Error) => active && setError(caught.message),
        ),
      0,
    );
    return () => {
      active = false;
      window.clearTimeout(initialLoad);
    };
  }, [load]);
  const filtered = useMemo(
    () =>
      members.filter((member) => {
        const query = search.trim().toLowerCase();
        return (
          (!query ||
            member.user.name.toLowerCase().includes(query) ||
            member.user.email.toLowerCase().includes(query)) &&
          (!role || member.role === role) &&
          (!memberStatus || member.status === memberStatus)
        );
      }),
    [memberStatus, members, role, search],
  );
  async function run<Result>(
    key: string,
    work: () => Promise<Result>,
    message: string | ((result: Result) => string),
  ) {
    if (pending) return;
    setPending(key);
    setError("");
    setSuccess("");
    try {
      const result = await work();
      await load();
      setSuccess(typeof message === "function" ? message(result) : message);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "The request failed.",
      );
    } finally {
      setPending("");
    }
  }
  function updateMember(member: Member, values: object, action: string) {
    if (!window.confirm(`${action} ${member.user.name}?`)) return;
    void run(
      member.id,
      () =>
        api(`/workspaces/${workspaceId}/members/${member.id}`, {
          method: "PATCH",
          body: JSON.stringify(values),
        }),
      "Membership updated.",
    );
  }
  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const email = String(new FormData(form).get("email") ?? "");
    await run(
      "invite",
      () =>
        api<InvitationMutationResult>(
          `/workspaces/${workspaceId}/invitations`,
          {
            method: "POST",
            body: JSON.stringify({ email }),
          },
        ),
      ({ emailDelivery }) =>
        emailDelivery === "preview"
          ? "Invitation created. Email delivery is not configured."
          : "Invitation created. The email provider accepted the request.",
    );
    if (!error) form.reset();
  }
  async function saveWorkspace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name") ?? "");
    await run(
      "workspace",
      () =>
        api(`/workspaces/${workspaceId}`, {
          method: "PATCH",
          body: JSON.stringify({ name }),
        }),
      "Workspace settings saved.",
    );
  }
  if (!workspace && !error)
    return (
      <section
        className="mt-8 rounded-2xl border bg-white p-6 shadow-sm"
        aria-label="Loading workspace administration"
      >
        <div className="h-6 w-52 animate-pulse rounded bg-slate-200" />
        <div className="mt-6 h-32 animate-pulse rounded bg-slate-100" />
      </section>
    );
  return (
    <section
      className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"
      aria-labelledby="workspace-admin-heading"
    >
      <div className="flex flex-col justify-between gap-3 sm:flex-row">
        <div>
          <p className="eyebrow">Workspace administration</p>
          <h2
            id="workspace-admin-heading"
            className="mt-1 text-2xl font-bold text-slate-950"
          >
            Team & workspace
          </h2>
          <p className="mt-2 text-sm text-slate-500">
            Manage active staff access, Agent invitations, and supported
            workspace settings.
          </p>
        </div>
        {workspace && <Badge tone="success">{workspace.status}</Badge>}
      </div>
      {error && (
        <p
          role="alert"
          className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </p>
      )}
      {success && (
        <p
          role="status"
          className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          {success}
        </p>
      )}
      {workspace && (
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <Stat label="Workspace" value={workspace.name} />
          <Stat label="Identifier" value={workspace.slug} />
          <Stat label="Active members" value={String(workspace.memberCount)} />
        </div>
      )}
      <div className="mt-9">
        <h3 className="text-lg font-semibold text-slate-950">Members</h3>
        <p className="mt-1 text-sm text-slate-500">
          Role and access changes take effect on the next request and socket
          connection.
        </p>
      </div>
      <div className="mt-4 grid gap-2 md:grid-cols-3">
        <input
          aria-label="Search members"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="ui-focus min-h-10 rounded-lg border px-3 text-sm"
          placeholder="Search name or email"
        />
        <select
          aria-label="Filter by role"
          value={role}
          onChange={(event) => setRole(event.target.value)}
          className="ui-focus min-h-10 rounded-lg border px-3 text-sm"
        >
          <option value="">All roles</option>
          <option value="admin">Admin</option>
          <option value="agent">Agent</option>
          <option value="customer">Customer</option>
        </select>
        <select
          aria-label="Filter by status"
          value={memberStatus}
          onChange={(event) => setMemberStatus(event.target.value)}
          className="ui-focus min-h-10 rounded-lg border px-3 text-sm"
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="deactivated">Deactivated</option>
        </select>
      </div>
      {filtered.length ? (
        <ul className="mt-4 divide-y rounded-xl border">
          {filtered.map((member) => (
            <li className="p-4" key={member.id}>
              <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-slate-900">
                      {member.user.name}
                    </p>
                    <Badge
                      tone={member.status === "active" ? "success" : "neutral"}
                    >
                      {member.status}
                    </Badge>
                  </div>
                  <p className="mt-1 break-all text-sm text-slate-500">
                    {member.user.email}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Joined {new Date(member.joinedAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={`Role for ${member.user.name}`}
                    value={member.role}
                    disabled={
                      member.role === "customer" ||
                      pending === member.id ||
                      member.user._id === currentUserId
                    }
                    onChange={(event) =>
                      updateMember(
                        member,
                        { role: event.target.value },
                        `Change the role for`,
                      )
                    }
                    className="ui-focus min-h-9 rounded-lg border px-2 text-sm"
                  >
                    <option value="admin">Admin</option>
                    <option value="agent">Agent</option>
                    {member.role === "customer" && (
                      <option value="customer">Customer</option>
                    )}
                  </select>
                  {member.role !== "customer" && (
                    <button
                      disabled={
                        pending === member.id ||
                        member.user._id === currentUserId
                      }
                      onClick={() =>
                        updateMember(
                          member,
                          {
                            status:
                              member.status === "active"
                                ? "deactivated"
                                : "active",
                          },
                          member.status === "active"
                            ? "Deactivate"
                            : "Reactivate",
                        )
                      }
                      className="ui-focus min-h-9 rounded-lg border px-3 text-sm font-semibold text-slate-700"
                    >
                      {member.status === "active" ? "Deactivate" : "Reactivate"}
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <Empty text="No members match the current filters." />
      )}
      <div className="mt-9 border-t pt-7">
        <h3 className="text-lg font-semibold">Agent invitations</h3>
        <form
          onSubmit={(event) => void invite(event)}
          className="mt-4 flex flex-col gap-2 sm:flex-row"
        >
          <input
            name="email"
            type="email"
            required
            maxLength={254}
            className="ui-focus min-h-10 flex-1 rounded-lg border px-3 text-sm"
            placeholder="agent@example.com"
          />
          <button
            disabled={pending === "invite"}
            className="ui-focus min-h-10 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white disabled:opacity-50"
          >
            {pending === "invite" ? "Sending…" : "Invite Agent"}
          </button>
        </form>
        <ul className="mt-4 grid gap-2 md:grid-cols-2">
          {invitations.map((invitation) => (
            <li className="rounded-lg border p-3" key={invitation.id}>
              <div className="flex justify-between gap-3">
                <div className="min-w-0">
                  <p className="break-all text-sm font-medium">
                    {invitation.email}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Expires {new Date(invitation.expiresAt).toLocaleString()}
                  </p>
                </div>
                <Badge
                  tone={
                    invitation.status === "pending"
                      ? "warning"
                      : invitation.status === "accepted"
                        ? "success"
                        : "neutral"
                  }
                >
                  {invitation.status}
                </Badge>
              </div>
              {invitation.status === "pending" && (
                <div className="mt-3 flex gap-3 text-xs font-semibold">
                  <button
                    disabled={Boolean(pending)}
                    onClick={() =>
                      void run(
                        invitation.id,
                        () =>
                          api<InvitationMutationResult>(
                            `/workspaces/${workspaceId}/invitations/${invitation.id}/resend`,
                            { method: "POST", body: "{}" },
                          ),
                        ({ emailDelivery }) =>
                          emailDelivery === "preview"
                            ? "Invitation resent. Email delivery is not configured."
                            : "Invitation resent. The email provider accepted the request.",
                      )
                    }
                    className="ui-focus text-indigo-700"
                  >
                    Resend
                  </button>
                  <button
                    disabled={Boolean(pending)}
                    onClick={() => {
                      if (
                        window.confirm(
                          `Cancel the invitation for ${invitation.email}?`,
                        )
                      )
                        void run(
                          invitation.id,
                          () =>
                            api(
                              `/workspaces/${workspaceId}/invitations/${invitation.id}`,
                              { method: "DELETE" },
                            ),
                          "Invitation cancelled.",
                        );
                    }}
                    className="ui-focus text-red-700"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
        {!invitations.length && (
          <Empty text="No invitations have been created." />
        )}
      </div>
      {workspace && (
        <div className="mt-9 border-t pt-7">
          <h3 className="text-lg font-semibold">Workspace settings</h3>
          <p className="mt-1 text-sm text-slate-500">
            Only the supported display name can be changed. The workspace
            identifier remains stable.
          </p>
          <form
            onSubmit={(event) => void saveWorkspace(event)}
            className="mt-4 flex flex-col gap-2 sm:flex-row"
          >
            <input
              name="name"
              required
              minLength={2}
              maxLength={100}
              defaultValue={workspace.name}
              key={workspace.updatedAt}
              className="ui-focus min-h-10 flex-1 rounded-lg border px-3 text-sm"
            />
            <button
              disabled={pending === "workspace"}
              className="ui-focus min-h-10 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white disabled:opacity-50"
            >
              Save settings
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border bg-slate-50 p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className="mt-2 truncate font-semibold text-slate-900">{value}</p>
    </div>
  );
}
function Empty({ text }: { text: string }) {
  return (
    <p className="mt-4 rounded-lg border border-dashed bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
      {text}
    </p>
  );
}
