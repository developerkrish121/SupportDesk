import {
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api } from "./api";
import { disconnectRealtime, realtime } from "./realtime";
import { Avatar, Badge, IconButton } from "./ui";

export type WorkspaceRole = "admin" | "agent" | "customer";

export type ShellSession = {
  user: { id?: string; name: string; email?: string; emailVerified: boolean };
  memberships: Array<{ workspaceId: string; role: string }>;
};

type NavigationItem = {
  label: string;
  href: string;
  icon: IconName;
};

type NavigationGroup = {
  label?: string;
  items: NavigationItem[];
};

type IconName =
  | "overview"
  | "tickets"
  | "create"
  | "knowledge"
  | "notifications"
  | "team"
  | "categories"
  | "sla"
  | "feedback";

function navigation(
  role: WorkspaceRole,
  workspaceId: string,
): NavigationGroup[] {
  const base = `/workspaces/${workspaceId}`;
  if (role === "admin")
    return [
      {
        items: [
          { label: "Overview", href: `${base}/dashboard`, icon: "overview" },
          { label: "Tickets", href: `${base}#tickets`, icon: "tickets" },
          {
            label: "Knowledge Base",
            href: `${base}#knowledge-base`,
            icon: "knowledge",
          },
          {
            label: "Notifications",
            href: `${base}#notifications`,
            icon: "notifications",
          },
        ],
      },
      {
        label: "Administration",
        items: [
          { label: "Team", href: `${base}#team`, icon: "team" },
          {
            label: "Ticket categories",
            href: `${base}#ticket-categories`,
            icon: "categories",
          },
          { label: "SLA policies", href: `${base}#sla-policies`, icon: "sla" },
          {
            label: "Customer feedback",
            href: `${base}#customer-feedback`,
            icon: "feedback",
          },
        ],
      },
    ];
  if (role === "agent")
    return [
      {
        items: [
          { label: "Dashboard", href: `${base}/dashboard`, icon: "overview" },
          {
            label: "Assigned tickets",
            href: `${base}#tickets`,
            icon: "tickets",
          },
          {
            label: "Knowledge Base",
            href: `${base}#knowledge-base`,
            icon: "knowledge",
          },
          {
            label: "Notifications",
            href: `${base}#notifications`,
            icon: "notifications",
          },
        ],
      },
    ];
  return [
    {
      items: [
        { label: "My tickets", href: `${base}#tickets`, icon: "tickets" },
        {
          label: "Create ticket",
          href: `${base}#create-ticket`,
          icon: "create",
        },
        {
          label: "Knowledge Base",
          href: `${base}/knowledge-base`,
          icon: "knowledge",
        },
        {
          label: "Notifications",
          href: `${base}#notifications`,
          icon: "notifications",
        },
      ],
    },
  ];
}

function isActive(pathname: string, hash: string, href: string) {
  const [targetPath, targetHash = ""] = href.split("#");
  if (targetHash === "tickets" && pathname.startsWith(`${targetPath}/tickets/`))
    return true;
  if (targetHash)
    return (
      pathname === targetPath &&
      (hash === `#${targetHash}` || (targetHash === "tickets" && !hash))
    );
  return pathname === targetPath;
}

export function AppShell({
  session,
  workspaceId,
  role,
  pageTitle,
  children,
}: {
  session: ShellSession;
  workspaceId: string;
  role: WorkspaceRole;
  pageTitle: string;
  children: ReactNode;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const drawerButton = useRef<HTMLButtonElement>(null);
  const firstDrawerLink = useRef<HTMLAnchorElement>(null);
  const userMenu = useRef<HTMLDivElement>(null);
  const groups = navigation(role, workspaceId);

  useEffect(() => {
    let active = true;
    async function loadUnread() {
      try {
        const result = await api<{ unread: number }>("/notifications?limit=1");
        if (active) setUnread(result.unread);
      } catch {
        // The notification indicator must not block workspace navigation.
      }
    }
    void loadUnread();
    const socket = realtime();
    const synchronize = () => void loadUnread();
    socket.on("notification:updated", synchronize);
    return () => {
      active = false;
      socket.off("notification:updated", synchronize);
    };
  }, []);

  useEffect(() => {
    if (drawerOpen) firstDrawerLink.current?.focus();
  }, [drawerOpen]);

  useEffect(() => {
    function close(event: MouseEvent) {
      if (!userMenu.current?.contains(event.target as Node))
        setUserMenuOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (drawerOpen) {
        setDrawerOpen(false);
        drawerButton.current?.focus();
      }
      setUserMenuOpen(false);
    }
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [drawerOpen]);

  async function logout() {
    setLoggingOut(true);
    setLogoutError("");
    try {
      await api("/auth/logout", { method: "POST", body: "{}" });
      disconnectRealtime();
      navigate("/login", { replace: true });
    } catch (error) {
      setLogoutError(
        error instanceof Error ? error.message : "Unable to sign out.",
      );
    } finally {
      setLoggingOut(false);
    }
  }

  const shortWorkspace =
    workspaceId.length > 12 ? workspaceId.slice(-6) : workspaceId;

  return (
    <div className="min-h-screen min-w-0 overflow-x-clip bg-slate-50 text-slate-900">
      <a
        href="#main-content"
        className="ui-focus fixed left-3 top-3 z-[70] -translate-y-20 rounded-lg bg-white px-4 py-2 text-sm font-semibold shadow-lg focus:translate-y-0"
      >
        Skip to content
      </a>
      <Sidebar
        groups={groups}
        pathname={location.pathname}
        hash={location.hash}
        workspaceId={workspaceId}
        role={role}
      />
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            className="absolute inset-0 bg-slate-950/30"
            aria-label="Close navigation"
            onClick={() => {
              setDrawerOpen(false);
              drawerButton.current?.focus();
            }}
          />
          <aside
            aria-label="Mobile workspace navigation"
            className="relative h-full w-[min(86vw,20rem)] overflow-y-auto bg-white shadow-2xl"
          >
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4">
              <Brand />
              <IconButton
                label="Close navigation"
                onClick={() => {
                  setDrawerOpen(false);
                  drawerButton.current?.focus();
                }}
              >
                <CloseIcon />
              </IconButton>
            </div>
            <WorkspaceSummary workspaceId={shortWorkspace} role={role} />
            <Navigation
              groups={groups}
              pathname={location.pathname}
              hash={location.hash}
              firstLinkRef={firstDrawerLink}
              onNavigate={() => setDrawerOpen(false)}
            />
          </aside>
        </div>
      )}
      <div className="min-w-0 lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6 lg:px-8">
          <IconButton
            ref={drawerButton}
            label="Open navigation"
            aria-expanded={drawerOpen}
            className="lg:hidden"
            onClick={() => setDrawerOpen(true)}
          >
            <MenuIcon />
          </IconButton>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-slate-500">
              Workspace {shortWorkspace}
            </p>
            <p className="truncate text-sm font-semibold text-slate-900">
              {pageTitle}
            </p>
          </div>
          <Link
            aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
            className="ui-focus relative inline-flex size-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
            to={`/workspaces/${workspaceId}#notifications`}
          >
            <Icon name="notifications" />
            {unread > 0 && (
              <span className="absolute right-1 top-1 min-w-4 rounded-full bg-indigo-600 px-1 text-center text-[10px] font-bold leading-4 text-white">
                {unread > 9 ? "9+" : unread}
              </span>
            )}
          </Link>
          <div className="relative" ref={userMenu}>
            <button
              aria-expanded={userMenuOpen}
              aria-haspopup="menu"
              className="ui-focus flex min-h-11 items-center gap-2 rounded-lg px-1.5 text-left hover:bg-slate-100"
              onClick={() => setUserMenuOpen((open) => !open)}
            >
              <Avatar name={session.user.name} />
              <span className="hidden max-w-40 sm:block">
                <span className="block truncate text-sm font-semibold">
                  {session.user.name}
                </span>
                <span className="block text-xs capitalize text-slate-500">
                  {role}
                </span>
              </span>
              <ChevronIcon />
            </button>
            {userMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-xl"
              >
                <div className="border-b border-slate-100 px-3 py-2">
                  <p className="truncate text-sm font-semibold">
                    {session.user.name}
                  </p>
                  {session.user.email && (
                    <p className="truncate text-xs text-slate-500">
                      {session.user.email}
                    </p>
                  )}
                  <div className="mt-2">
                    <Badge tone="primary">{role}</Badge>
                  </div>
                </div>
                <Link
                  role="menuitem"
                  className="ui-focus mt-1 block rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  to="/app"
                  onClick={() => setUserMenuOpen(false)}
                >
                  Switch workspace
                </Link>
                <button
                  role="menuitem"
                  disabled={loggingOut}
                  className="ui-focus block w-full rounded-lg px-3 py-2 text-left text-sm text-red-700 hover:bg-red-50 disabled:opacity-50"
                  onClick={() => void logout()}
                >
                  {loggingOut ? "Signing out…" : "Sign out"}
                </button>
                {logoutError && (
                  <p role="alert" className="px-3 py-2 text-xs text-red-700">
                    {logoutError}
                  </p>
                )}
              </div>
            )}
          </div>
        </header>
        <main
          id="main-content"
          className="min-w-0 overflow-x-clip px-4 py-6 sm:px-6 lg:px-8 lg:py-8"
        >
          <div className="mx-auto min-w-0 max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  );
}

function Sidebar({
  groups,
  pathname,
  hash,
  workspaceId,
  role,
}: {
  groups: NavigationGroup[];
  pathname: string;
  hash: string;
  workspaceId: string;
  role: WorkspaceRole;
}) {
  const shortWorkspace =
    workspaceId.length > 12 ? workspaceId.slice(-6) : workspaceId;
  return (
    <aside
      aria-label="Workspace navigation"
      className="fixed inset-y-0 left-0 z-40 hidden w-64 border-r border-slate-200 bg-white lg:block"
    >
      <div className="flex h-16 items-center border-b border-slate-200 px-5">
        <Brand />
      </div>
      <WorkspaceSummary workspaceId={shortWorkspace} role={role} />
      <Navigation groups={groups} pathname={pathname} hash={hash} />
    </aside>
  );
}

function Brand() {
  return (
    <Link className="ui-focus flex items-center gap-2 rounded-md" to="/app">
      <span className="flex size-8 items-center justify-center rounded-lg bg-indigo-600 font-bold text-white">
        S
      </span>
      <span className="text-base font-bold tracking-tight text-slate-950">
        SupportDesk
      </span>
    </Link>
  );
}

function WorkspaceSummary({
  workspaceId,
  role,
}: {
  workspaceId: string;
  role: WorkspaceRole;
}) {
  return (
    <div className="mx-3 mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <p className="text-xs font-medium text-slate-500">Current workspace</p>
      <div className="mt-1 flex items-center justify-between gap-2">
        <p className="truncate text-sm font-semibold">
          Workspace {workspaceId}
        </p>
        <Badge tone="primary">{role}</Badge>
      </div>
    </div>
  );
}

function Navigation({
  groups,
  pathname,
  hash,
  firstLinkRef,
  onNavigate,
}: {
  groups: NavigationGroup[];
  pathname: string;
  hash: string;
  firstLinkRef?: RefObject<HTMLAnchorElement | null>;
  onNavigate?: () => void;
}) {
  let linkIndex = 0;
  return (
    <nav className="space-y-5 px-3 py-5">
      {groups.map((group, groupIndex) => (
        <div key={group.label ?? groupIndex}>
          {group.label && (
            <p className="mb-2 px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {group.label}
            </p>
          )}
          <ul className="space-y-1">
            {group.items.map((item) => {
              const active = isActive(pathname, hash, item.href);
              const currentIndex = linkIndex++;
              return (
                <li key={item.label}>
                  <Link
                    ref={currentIndex === 0 ? firstLinkRef : undefined}
                    aria-current={active ? "page" : undefined}
                    className={`ui-focus flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors ${active ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-50 hover:text-slate-950"}`}
                    to={item.href}
                    onClick={onNavigate}
                  >
                    <Icon name={item.icon} />
                    <span>{item.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Icon({ name }: { name: IconName }) {
  const paths: Record<IconName, ReactNode> = {
    overview: (
      <>
        <path d="M4 13h6V4H4v9Zm10 7h6V11h-6v9ZM4 20h6v-3H4v3Zm10-13h6V4h-6v3Z" />
      </>
    ),
    tickets: (
      <>
        <path d="M5 5h14v4a3 3 0 0 0 0 6v4H5v-4a3 3 0 0 0 0-6V5Z" />
        <path d="M9 9h6M9 13h4" />
      </>
    ),
    create: (
      <>
        <path d="M12 5v14M5 12h14" />
      </>
    ),
    knowledge: (
      <>
        <path d="M4 5.5A3.5 3.5 0 0 1 7.5 2H11v17H7.5A3.5 3.5 0 0 0 4 22V5.5ZM20 5.5A3.5 3.5 0 0 0 16.5 2H13v17h3.5A3.5 3.5 0 0 1 20 22V5.5Z" />
      </>
    ),
    notifications: (
      <>
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4" />
      </>
    ),
    team: (
      <>
        <circle cx="9" cy="8" r="3" />
        <circle cx="17" cy="9" r="2" />
        <path d="M3 20a6 6 0 0 1 12 0M15 15a5 5 0 0 1 6 5" />
      </>
    ),
    categories: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
        <rect x="14" y="14" width="7" height="7" rx="1" />
      </>
    ),
    sla: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    feedback: (
      <>
        <path d="M4 4h16v12H8l-4 4V4Z" />
        <path d="M8 9h8M8 12h5" />
      </>
    ),
  };
  return (
    <svg
      aria-hidden="true"
      className="size-5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
    >
      {paths[name]}
    </svg>
  );
}

function MenuIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-4 text-slate-400"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      <path d="m8 10 4 4 4-4" />
    </svg>
  );
}
