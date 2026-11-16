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
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
