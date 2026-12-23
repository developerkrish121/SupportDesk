import { lazy, type ReactNode, Suspense, useEffect, useState } from "react";
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useParams,
} from "react-router-dom";
import { api } from "./api";
import { AppShell, type ShellSession, type WorkspaceRole } from "./AppShell";
import { Notifications } from "./Notifications";
import { SlaAdmin } from "./SlaAdmin";
import { WorkspaceTickets } from "./WorkspaceTickets";
import { WorkspaceAdmin } from "./WorkspaceAdmin";
import {
  Landing,
  Login,
  Recovery,
  Register,
  TokenAction,
  WorkspaceCreate,
  WorkspaceSelector,
} from "./PublicExperience";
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

type Session = ShellSession;
type WorkspaceSection =
  | "tickets"
  | "create-ticket"
  | "knowledge-base"
  | "notifications"
  | "team"
  | "ticket-categories"
  | "sla-policies"
  | "customer-feedback";

const sectionTitles: Record<WorkspaceSection, string> = {
  tickets: "Tickets",
  "create-ticket": "Create ticket",
  "knowledge-base": "Knowledge Base",
  notifications: "Notifications",
  team: "Team & workspace",
  "ticket-categories": "Ticket categories",
  "sla-policies": "SLA policies",
  "customer-feedback": "Customer feedback",
};

function ScrollToTop() {
  const location = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [location.pathname, location.hash]);
  return null;
}

const routeMetadata: Record<string, { title: string; description: string }> = {
  "/": {
    title: "SupportDesk | Secure customer support workspace",
    description:
      "Manage customer support tickets, team collaboration, service levels, knowledge, and feedback in one secure workspace.",
  },
  "/login": {
    title: "Sign in | SupportDesk",
    description: "Sign in to your SupportDesk workspace.",
  },
  "/register/admin": {
    title: "Create an Admin account | SupportDesk",
    description: "Create an Admin account and start a SupportDesk workspace.",
  },
  "/register/customer": {
    title: "Customer registration | SupportDesk",
    description: "Register for customer access to an existing workspace.",
  },
  "/verify-email": {
    title: "Verify email | SupportDesk",
    description: "Verify your email address to activate SupportDesk access.",
  },
  "/forgot-password": {
    title: "Forgot password | SupportDesk",
    description: "Request secure SupportDesk password-reset instructions.",
  },
  "/resend-verification": {
    title: "Resend verification | SupportDesk",
    description: "Request new SupportDesk email-verification instructions.",
  },
  "/reset-password": {
    title: "Reset password | SupportDesk",
    description: "Choose a new password for your SupportDesk account.",
  },
  "/invite/accept": {
    title: "Accept invitation | SupportDesk",
    description: "Accept an invitation to join a SupportDesk workspace.",
  },
  "/app": {
    title: "Your workspaces | SupportDesk",
    description: "Choose a SupportDesk workspace to continue.",
  },
  "/workspaces/new": {
    title: "Create workspace | SupportDesk",
    description: "Create and configure a new SupportDesk workspace.",
  },
};

function RouteMetadata() {
  const location = useLocation();

  useEffect(() => {
    let metadata = routeMetadata[location.pathname];
    if (!metadata && /^\/workspaces\/[^/]+\/dashboard$/.test(location.pathname))
      metadata = {
        title: "Dashboard | SupportDesk",
        description: "Review current support workload and performance.",
      };
    if (
      !metadata &&
      /^\/workspaces\/[^/]+\/tickets\/[^/]+$/.test(location.pathname)
    )
      metadata = {
        title: "Ticket details | SupportDesk",
        description: "Review an authorized ticket and its conversation.",
      };
    if (
      !metadata &&
      /\/knowledge-base\/articles\/[^/]+$/.test(location.pathname)
    )
      metadata = {
        title: "Knowledge Base article | SupportDesk",
        description: "Read a published SupportDesk Knowledge Base article.",
      };
    if (!metadata && /\/knowledge-base$/.test(location.pathname))
      metadata = {
        title: "Knowledge Base | SupportDesk",
        description: "Browse published help articles for this workspace.",
      };
    if (!metadata && /^\/workspaces\/[^/]+$/.test(location.pathname)) {
      const section = (location.hash.slice(1) || "tickets") as WorkspaceSection;
      const title = sectionTitles[section] ?? "Workspace";
      metadata = {
        title: `${title} | SupportDesk`,
        description: `Use the ${title.toLowerCase()} area in your SupportDesk workspace.`,
      };
    }
    metadata ??= {
      title: "Page not found | SupportDesk",
      description: "The requested SupportDesk page could not be found.",
    };

    document.title = metadata.title;
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute("content", metadata.description);
    document
      .querySelector('meta[property="og:title"]')
      ?.setAttribute("content", metadata.title);
    document
      .querySelector('meta[property="og:description"]')
      ?.setAttribute("content", metadata.description);
    document
      .querySelector('meta[property="og:url"]')
      ?.setAttribute("content", window.location.href);
  }, [location.hash, location.pathname]);

  return null;
}

function NotFound() {
  const [authenticated, setAuthenticated] = useState(false);

  useEffect(() => {
    let active = true;
    api<Session>("/auth/session")
      .then(() => {
        if (active) setAuthenticated(true);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="grid min-h-screen place-items-center overflow-hidden bg-slate-50 px-4 py-12 text-slate-950">
      <section className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-sm sm:p-10">
        <Link
          aria-label="SupportDesk home"
          className="ui-focus mx-auto inline-flex items-center gap-2 rounded-lg"
          to={authenticated ? "/app" : "/"}
        >
          <span className="flex size-10 items-center justify-center rounded-xl bg-indigo-600 font-bold text-white">
            S
          </span>
          <span className="text-lg font-bold tracking-tight">SupportDesk</span>
        </Link>
        <p className="mt-8 text-sm font-bold uppercase tracking-[0.2em] text-indigo-700">
          Error 404
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
          Page not found
        </h1>
        <p className="mx-auto mt-4 max-w-md text-sm leading-6 text-slate-600 sm:text-base">
          The page may have moved, or the address may be incorrect. Your account
          and workspace data have not been changed.
        </p>
        <Link
          className="ui-focus mt-7 inline-flex min-h-11 items-center justify-center rounded-lg bg-indigo-600 px-5 text-sm font-semibold text-white hover:bg-indigo-700"
          to={authenticated ? "/app" : "/"}
        >
          {authenticated ? "Go to your workspaces" : "Return home"}
        </Link>
      </section>
    </main>
  );
}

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

function WorkspaceHome() {
  const location = useLocation();
  const { workspaceId, ticketId } = useParams();
  const [session, setSession] = useState<Session | null>();
  const [role, setRole] = useState<WorkspaceRole>();
  const [status, setStatus] = useState("");
  useEffect(() => {
    api<Session>("/auth/session")
      .then((session) => {
        setSession(session);
        const membership = session.memberships.find(
          (item) => String(item.workspaceId) === workspaceId,
        );
        if (!membership) {
          setStatus("Workspace access is unavailable.");
          return;
        }
        const currentRole = membership.role as WorkspaceRole;
        setRole(currentRole);
      })
      .catch((error: Error) => {
        setSession(null);
        setStatus(error.message);
      });
  }, [workspaceId]);

  if (session === undefined)
    return (
      <Shell>
        <p className="mt-8" role="status">
          Loading workspace…
        </p>
      </Shell>
    );
  if (session === null) return <Navigate to="/login" replace />;
  if (!role)
    return (
      <Shell>
        <Card title="Workspace unavailable">
          <p role="alert" className="mt-3 text-sm text-red-700">
            {status || "Workspace access is unavailable."}
          </p>
          <Link className="mt-5 inline-block text-blue-700" to="/app">
            Return to your workspaces
          </Link>
        </Card>
      </Shell>
    );
  const requestedSection = (location.hash.slice(1) ||
    "tickets") as WorkspaceSection;
  const allowedSections: Record<WorkspaceRole, WorkspaceSection[]> = {
    admin: [
      "tickets",
      "knowledge-base",
      "notifications",
      "team",
      "ticket-categories",
      "sla-policies",
      "customer-feedback",
    ],
    agent: ["tickets", "knowledge-base", "notifications"],
    customer: ["tickets", "create-ticket", "notifications"],
  };
  if (!ticketId && !allowedSections[role].includes(requestedSection))
    return <Navigate replace to={`/workspaces/${workspaceId}#tickets`} />;
  const pageTitle = ticketId
    ? "Ticket details"
    : sectionTitles[requestedSection];
  return (
    <AppShell
      session={session}
      workspaceId={workspaceId!}
      role={role}
      pageTitle={pageTitle}
    >
      {ticketId && (
        <WorkspaceTickets
          workspaceId={workspaceId!}
          role={role}
          initialTicketId={ticketId}
        />
      )}
      {!ticketId && requestedSection === "team" && role === "admin" && (
        <div id="team">
          <WorkspaceAdmin
            workspaceId={workspaceId!}
            currentUserId={session.user.id ?? ""}
          />
        </div>
      )}
      {!ticketId && requestedSection === "knowledge-base" && (
        <div id="knowledge-base">
          <KnowledgeBase workspaceId={workspaceId!} role={role} />
        </div>
      )}
      {!ticketId &&
        ["tickets", "create-ticket", "ticket-categories"].includes(
          requestedSection,
        ) && (
          <div id={requestedSection}>
            <WorkspaceTickets
              workspaceId={workspaceId!}
              role={role}
              view={
                requestedSection as
                  "tickets" | "create-ticket" | "ticket-categories"
              }
            />
          </div>
        )}
      {!ticketId && requestedSection === "sla-policies" && role === "admin" && (
        <div id="sla-policies">
          <SlaAdmin workspaceId={workspaceId!} />
        </div>
      )}
      {!ticketId &&
        requestedSection === "customer-feedback" &&
        role === "admin" && (
          <div id="customer-feedback">
            <Suspense fallback={<p className="mt-8">Loading feedback...</p>}>
              <FeedbackAdmin workspaceId={workspaceId!} />
            </Suspense>
          </div>
        )}
      {!ticketId && requestedSection === "notifications" && (
        <div id="notifications">
          <Notifications />
        </div>
      )}
    </AppShell>
  );
}

function DashboardRoute() {
  const { workspaceId } = useParams();
  const [session, setSession] = useState<Session | null>();
  const [role, setRole] = useState<"admin" | "agent" | null>();
  useEffect(() => {
    api<Session>("/auth/session")
      .then((session) => {
        setSession(session);
        const membership = session.memberships.find(
          (item) => String(item.workspaceId) === workspaceId,
        );
        setRole(
          membership?.role === "admin" || membership?.role === "agent"
            ? membership.role
            : null,
        );
      })
      .catch(() => {
        setSession(null);
        setRole(null);
      });
  }, [workspaceId]);
  if (role === undefined || session === undefined)
    return (
      <Shell>
        <p className="mt-8">Loading dashboard...</p>
      </Shell>
    );
  if (session === null) return <Navigate to="/login" replace />;
  if (!role) return <Navigate to={`/workspaces/${workspaceId}`} replace />;
  return (
    <AppShell
      session={session}
      workspaceId={workspaceId!}
      role={role}
      pageTitle={role === "admin" ? "Overview" : "Dashboard"}
    >
      <Suspense fallback={<p className="mt-8">Loading dashboard...</p>}>
        <Dashboard workspaceId={workspaceId!} role={role} />
      </Suspense>
    </AppShell>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <RouteMetadata />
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
        <Route path="/app" element={<WorkspaceSelector />} />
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
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
}
