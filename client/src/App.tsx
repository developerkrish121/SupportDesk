import {
  type FormEvent,
  lazy,
  type ReactNode,
  Suspense,
  useEffect,
  useState,
} from "react";
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { api } from "./api";
import { Notifications } from "./Notifications";
import { SlaAdmin } from "./SlaAdmin";
import { WorkspaceTickets } from "./WorkspaceTickets";
import {
  KnowledgeBase,
  KnowledgeBaseArticle,
  KnowledgeBaseBrowse,
} from "./KnowledgeBase";

const Dashboard = lazy(() =>
  import("./Dashboard").then((module) => ({ default: module.Dashboard })),
);
const FeedbackAdmin = lazy(() =>
  import("./FeedbackAdmin").then((module) => ({
    default: module.FeedbackAdmin,
  })),
);

type Session = {
  user: { name: string; emailVerified: boolean };
  memberships: Array<{ workspaceId: string; role: string }>;
};

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 text-slate-900">
      <div className="mx-auto max-w-3xl">
        <Link to="/" className="text-xl font-bold text-blue-700">
          SupportDesk
        </Link>
        {children}
      </div>
    </main>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {children}
    </section>
  );
}

function Field({
  name,
  label,
  type = "text",
  required = true,
}: {
  name: string;
  label: string;
  type?: string;
  required?: boolean;
}) {
  return (
    <label className="block text-sm font-medium text-slate-700">
      {label}
      <input
        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
        name={name}
        type={type}
        required={required}
      />
    </label>
  );
}

function FormPage({
  title,
  fields,
  action,
  submit,
}: {
  title: string;
  fields: ReactNode;
  action: string;
  submit: (values: Record<string, string>) => Promise<string>;
}) {
  const [status, setStatus] = useState<{ message?: string; error?: string }>(
    {},
  );
  const [busy, setBusy] = useState(false);
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setStatus({});
    try {
      setStatus({
        message: await submit(
          Object.fromEntries(new FormData(event.currentTarget)) as Record<
            string,
            string
          >,
        ),
      });
    } catch (error) {
      setStatus({
        error: error instanceof Error ? error.message : "Request failed.",
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <Shell>
      <Card title={title}>
        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          {fields}
          <button
            disabled={busy}
            className="w-full rounded-lg bg-blue-700 px-4 py-2.5 font-semibold text-white disabled:opacity-60"
          >
            {busy ? "Please wait..." : action}
          </button>
        </form>
        {status.error && (
          <p role="alert" className="mt-4 text-sm text-red-700">
            {status.error}
          </p>
        )}
        {status.message && (
          <p
            role="status"
            className="mt-4 rounded-lg bg-green-50 p-3 text-sm text-green-800"
          >
            {status.message}
          </p>
        )}
      </Card>
    </Shell>
  );
}

const credentials = (
  <>
    <Field name="email" label="Email" type="email" />
    <Field name="password" label="Password" type="password" />
  </>
);
const registration = (
  <>
    <Field name="name" label="Name" />
    {credentials}
  </>
);
const messageWithPreview = (value: {
  message: string;
  developmentPreview?: string;
}) =>
  value.developmentPreview
    ? `${value.message} Development link: ${value.developmentPreview}`
    : value.message;

function Login() {
  const navigate = useNavigate();
  return (
    <FormPage
      title="Sign in"
      fields={credentials}
      action="Sign in"
      submit={async (values) => {
        await api("/auth/login", {
          method: "POST",
          body: JSON.stringify(values),
        });
        navigate("/app");
        return "Signed in.";
      }}
    />
  );
}

function Register({ customer = false }: { customer?: boolean }) {
  return (
    <FormPage
      title={customer ? "Customer registration" : "Create an admin account"}
      fields={
        <>
          {registration}
          {customer && <Field name="workspaceSlug" label="Workspace slug" />}
        </>
      }
      action="Register"
      submit={async (values) =>
        messageWithPreview(
          await api(
            customer ? "/auth/customer/register" : "/auth/admin/register",
            { method: "POST", body: JSON.stringify(values) },
          ),
        )
      }
    />
  );
}

function TokenAction({ kind }: { kind: "verify" | "reset" | "invite" }) {
  const [params] = useSearchParams();
  const titles = {
    verify: "Verify email",
    reset: "Reset password",
    invite: "Accept invitation",
  };
  const fields = (
    <>
      <input type="hidden" name="token" value={params.get("token") ?? ""} />
      {kind === "reset" && (
        <Field name="password" label="New password" type="password" />
      )}
      {kind === "invite" && (
        <>
          <Field name="name" label="Name (new users)" required={false} />
          <Field
            name="password"
            label="Password (new users)"
            type="password"
            required={false}
          />
        </>
      )}
    </>
  );
  return (
    <FormPage
      title={titles[kind]}
      fields={fields}
      action={titles[kind]}
      submit={async (values) =>
        (
          await api<{ message: string }>(
            kind === "verify"
              ? "/auth/email/verify"
              : kind === "reset"
                ? "/auth/password/reset"
                : "/invitations/accept",
            { method: "POST", body: JSON.stringify(values) },
          )
        ).message
      }
    />
  );
}

function Recovery({ forgot = false }: { forgot?: boolean }) {
  return (
    <FormPage
      title={forgot ? "Forgot password" : "Resend verification"}
      fields={<Field name="email" label="Email" type="email" />}
      action="Send instructions"
      submit={async (values) =>
        messageWithPreview(
          await api(forgot ? "/auth/password/forgot" : "/auth/email/resend", {
            method: "POST",
            body: JSON.stringify(values),
          }),
        )
      }
    />
  );
}

function AppHome() {
  const [session, setSession] = useState<Session | null>();
  useEffect(() => {
    api<Session>("/auth/session")
      .then(setSession)
      .catch(() => setSession(null));
  }, []);
  if (session === undefined)
    return (
      <Shell>
        <p className="mt-8">Loading...</p>
      </Shell>
    );
  if (session === null) return <Navigate to="/login" replace />;
  return (
    <Shell>
      <Card title={`Welcome, ${session.user.name}`}>
        <p className="mt-3 text-slate-600">
          {session.user.emailVerified
            ? "Your email is verified."
            : "Verify your email before creating a workspace."}
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            className="rounded-lg bg-blue-700 px-4 py-2 text-white"
            to="/workspaces/new"
          >
            Create workspace
          </Link>
          {session.memberships.map((membership) => (
            <Link
              key={`${membership.workspaceId}-${membership.role}`}
              className="rounded-lg border px-4 py-2"
              to={`/workspaces/${membership.workspaceId}`}
            >
              {membership.role} workspace
            </Link>
          ))}
        </div>
      </Card>
    </Shell>
  );
}

function WorkspaceCreate() {
  const navigate = useNavigate();
  return (
    <FormPage
      title="Create workspace"
      fields={
        <>
          <Field name="name" label="Workspace name" />
          <Field name="slug" label="Workspace slug" />
        </>
      }
      action="Create workspace"
      submit={async (values) => {
        const result = await api<{ workspace: { id: string } }>("/workspaces", {
          method: "POST",
          body: JSON.stringify(values),
        });
        navigate(`/workspaces/${result.workspace.id}`);
        return "Workspace created.";
      }}
    />
  );
}

function WorkspaceHome() {
  const { workspaceId, ticketId } = useParams();
  const [role, setRole] = useState<"admin" | "agent" | "customer">();
  const [members, setMembers] = useState<
    Array<{
      id: string;
      user: { name: string; email: string };
      role: string;
      status: string;
    }>
  >([]);
  const [status, setStatus] = useState("");
  useEffect(() => {
    api<Session>("/auth/session")
      .then(async (session) => {
        const membership = session.memberships.find(
          (item) => String(item.workspaceId) === workspaceId,
        );
        if (!membership) throw new Error("Workspace access is unavailable.");
        const currentRole = membership.role as "admin" | "agent" | "customer";
        setRole(currentRole);
        if (currentRole === "admin") {
          setMembers(
            (
              await api<{ members: typeof members }>(
                `/workspaces/${workspaceId}/members`,
              )
            ).members,
          );
        }
      })
      .catch((error: Error) => setStatus(error.message));
  }, [workspaceId]);

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("");
    try {
      const values = Object.fromEntries(new FormData(event.currentTarget));
      const result = await api<{ developmentPreview?: string }>(
        `/workspaces/${workspaceId}/invitations`,
        { method: "POST", body: JSON.stringify(values) },
      );
      setStatus(
        result.developmentPreview
          ? `Invitation created. Development link: ${result.developmentPreview}`
          : "Invitation sent.",
      );
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Request failed.");
    }
  }

  return (
    <Shell>
      {role === "admin" && (
        <Card title="Workspace team">
          <p className="mt-3 text-slate-600">
            Manage workspace members, invitations, and support operations.
          </p>
          <ul className="mt-6 divide-y">
            {members.map((member) => (
              <li className="py-3" key={member.id}>
                <span className="font-medium">{member.user.name}</span>
                <span className="ml-2 text-sm text-slate-500">
                  {member.user.email} · {member.role} · {member.status}
                </span>
              </li>
            ))}
          </ul>
          <form onSubmit={invite} className="mt-6 space-y-4">
            <Field name="email" label="Agent email" type="email" />
            <button className="rounded-lg bg-blue-700 px-4 py-2 text-white">
              Send invitation
            </button>
          </form>
          {status && (
            <p role="status" className="mt-4 text-sm text-slate-700">
              {status}
            </p>
          )}
        </Card>
      )}
      {role !== "customer" && (
        <Link
          className="mt-8 inline-block rounded-lg bg-blue-700 px-4 py-2 text-white"
          to={`/workspaces/${workspaceId}/dashboard`}
        >
          Open dashboard
        </Link>
      )}
      {role && <KnowledgeBase workspaceId={workspaceId!} role={role} />}
      {role && (
        <WorkspaceTickets
          workspaceId={workspaceId!}
          role={role}
          initialTicketId={ticketId}
        />
      )}
      {role === "admin" && <SlaAdmin workspaceId={workspaceId!} />}
      {role === "admin" && (
        <Suspense fallback={<p className="mt-8">Loading feedback...</p>}>
          <FeedbackAdmin workspaceId={workspaceId!} />
        </Suspense>
      )}
      {role && <Notifications />}
    </Shell>
  );
}

function DashboardRoute() {
  const { workspaceId } = useParams();
  const [role, setRole] = useState<"admin" | "agent" | null>();
  useEffect(() => {
    api<Session>("/auth/session")
      .then((session) => {
        const membership = session.memberships.find(
          (item) => String(item.workspaceId) === workspaceId,
        );
        setRole(
          membership?.role === "admin" || membership?.role === "agent"
            ? membership.role
            : null,
        );
      })
      .catch(() => setRole(null));
  }, [workspaceId]);
  if (role === undefined)
    return (
      <Shell>
        <p className="mt-8">Loading dashboard...</p>
      </Shell>
    );
  if (!role) return <Navigate to={`/workspaces/${workspaceId}`} replace />;
  return (
    <Shell>
      <Suspense fallback={<p className="mt-8">Loading dashboard...</p>}>
        <Dashboard workspaceId={workspaceId!} role={role} />
      </Suspense>
    </Shell>
  );
}

function Landing() {
  return (
    <Shell>
      <Card title="Customer support, organized">
        <p className="mt-4 text-slate-600">
          Secure workspace access for administrators, agents, and customers.
        </p>
        <nav className="mt-6 flex flex-wrap gap-3">
          <Link
            className="rounded-lg bg-blue-700 px-4 py-2 text-white"
            to="/register/admin"
          >
            Create workspace account
          </Link>
          <Link className="rounded-lg border px-4 py-2" to="/login">
            Sign in
          </Link>
          <Link className="rounded-lg border px-4 py-2" to="/register/customer">
            Customer registration
          </Link>
        </nav>
      </Card>
    </Shell>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register/admin" element={<Register />} />
        <Route path="/register/customer" element={<Register customer />} />
        <Route path="/verify-email" element={<TokenAction kind="verify" />} />
        <Route path="/forgot-password" element={<Recovery forgot />} />
        <Route path="/resend-verification" element={<Recovery />} />
        <Route path="/reset-password" element={<TokenAction kind="reset" />} />
        <Route path="/invite/accept" element={<TokenAction kind="invite" />} />
        <Route path="/app" element={<AppHome />} />
        <Route path="/workspaces/new" element={<WorkspaceCreate />} />
        <Route path="/workspaces/:workspaceId" element={<WorkspaceHome />} />
        <Route
          path="/workspaces/:workspaceId/knowledge-base"
          element={<KnowledgeBaseBrowse />}
        />
        <Route
          path="/workspaces/:workspaceId/knowledge-base/articles/:slug"
          element={<KnowledgeBaseArticle />}
        />
        <Route
          path="/workspaces/:workspaceId/tickets/:ticketId"
          element={<WorkspaceHome />}
        />
        <Route
          path="/workspaces/:workspaceId/dashboard"
          element={<DashboardRoute />}
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
