import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "./api";
import type { ShellSession } from "./AppShell";

type Outcome = { message: string; developmentPreview?: string };

function Brand({ inverse = false }: { inverse?: boolean }) {
  return (
    <Link className="ui-focus inline-flex items-center gap-2 rounded-lg" to="/">
      <span className="flex size-9 items-center justify-center rounded-xl bg-indigo-600 text-sm font-bold text-white shadow-sm">
        S
      </span>
      <span
        className={`text-base font-bold tracking-tight ${inverse ? "text-white" : "text-slate-950"}`}
      >
        SupportDesk
      </span>
    </Link>
  );
}

function PublicNavigation() {
  const [open, setOpen] = useState(false);
  return (
    <header className="border-b border-slate-200/80 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Brand />
        <nav
          aria-label="Public navigation"
          className="hidden items-center gap-7 md:flex"
        >
          <a
            className="ui-focus rounded text-sm font-medium text-slate-600 hover:text-slate-950"
            href="#capabilities"
          >
            Capabilities
          </a>
          <Link
            className="ui-focus rounded text-sm font-medium text-slate-600 hover:text-slate-950"
            to="/register/customer"
          >
            Customer access
          </Link>
          <Link
            className="ui-focus rounded text-sm font-semibold text-slate-700 hover:text-slate-950"
            to="/login"
          >
            Sign in
          </Link>
          <Link
            className="ui-focus rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
            to="/register/admin"
          >
            Create workspace
          </Link>
        </nav>
        <button
          aria-expanded={open}
          aria-label={open ? "Close navigation" : "Open navigation"}
          className="ui-focus inline-flex size-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 md:hidden"
          onClick={() => setOpen((value) => !value)}
        >
          <MenuIcon open={open} />
        </button>
      </div>
      {open && (
        <nav
          aria-label="Mobile public navigation"
          className="border-t border-slate-200 bg-white px-4 py-4 md:hidden"
        >
          <div className="mx-auto grid max-w-7xl gap-2">
            <a
              className="ui-focus rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              href="#capabilities"
              onClick={() => setOpen(false)}
            >
              Capabilities
            </a>
            <Link
              className="ui-focus rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              to="/register/customer"
              onClick={() => setOpen(false)}
            >
              Customer access
            </Link>
            <Link
              className="ui-focus rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              to="/login"
              onClick={() => setOpen(false)}
            >
              Sign in
            </Link>
            <Link
              className="ui-focus rounded-lg bg-indigo-600 px-3 py-2.5 text-center text-sm font-semibold text-white"
              to="/register/admin"
              onClick={() => setOpen(false)}
            >
              Create workspace
            </Link>
          </div>
        </nav>
      )}
    </header>
  );
}

function PublicFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <Brand />
        <nav
          aria-label="Footer navigation"
          className="flex flex-wrap gap-5 text-sm"
        >
          <Link className="text-slate-600 hover:text-slate-950" to="/login">
            Sign in
          </Link>
          <Link
            className="text-slate-600 hover:text-slate-950"
            to="/register/admin"
          >
            Admin registration
          </Link>
          <Link
            className="text-slate-600 hover:text-slate-950"
            to="/register/customer"
          >
            Customer registration
          </Link>
        </nav>
        <div className="text-xs leading-5 text-slate-500 sm:text-right">
          <p>Secure, workspace-scoped customer support.</p>
          <p>© {year} SupportDesk.</p>
        </div>
      </div>
    </footer>
  );
}

export function Landing() {
  const capabilities = [
    {
      title: "Structured ticket operations",
      description:
        "Manage assignment, priority, status, conversations, attachments, and complete activity history in one workspace.",
      icon: "ticket",
    },
    {
      title: "Focused team collaboration",
      description:
        "Keep public replies separate from private internal notes while enforcing role and workspace access.",
      icon: "team",
    },
    {
      title: "Knowledge at the point of need",
      description:
        "Publish searchable help content and give support teams a controlled article lifecycle.",
      icon: "book",
    },
    {
      title: "SLA visibility",
      description:
        "Define response and resolution targets, surface warnings, and review compliance from operational dashboards.",
      icon: "clock",
    },
    {
      title: "Actionable analytics",
      description:
        "Review workload, ticket trends, SLA performance, and customer satisfaction using persisted workspace data.",
      icon: "chart",
    },
    {
      title: "Real-time service updates",
      description:
        "Keep ticket conversations and notifications current with secure real-time delivery and polling fallback.",
      icon: "signal",
    },
  ];
  return (
    <div className="min-h-screen bg-white text-slate-950">
      <PublicNavigation />
      <main>
        <section className="overflow-hidden border-b border-slate-200 bg-slate-50">
          <div className="mx-auto grid max-w-7xl gap-12 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-[0.9fr_1.1fr] lg:items-center lg:px-8 lg:py-24">
            <div className="min-w-0">
              <p className="inline-flex rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                Multi-tenant customer support operations
              </p>
              <h1 className="mt-6 max-w-2xl text-4xl font-semibold tracking-tight text-slate-950 sm:text-5xl lg:text-6xl lg:leading-[1.08]">
                Customer support, organized around the work.
              </h1>
              <p className="mt-6 max-w-xl text-lg leading-8 text-slate-600">
                SupportDesk gives Admins, Agents, and Customers a secure place
                to resolve tickets, share knowledge, track service levels, and
                understand support performance.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link
                  className="ui-focus inline-flex min-h-11 items-center justify-center rounded-lg bg-indigo-600 px-5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
                  to="/register/admin"
                >
                  Create an Admin workspace
                </Link>
                <Link
                  className="ui-focus inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
                  to="/login"
                >
                  Sign in to SupportDesk
                </Link>
              </div>
              <p className="mt-4 text-sm text-slate-500">
                Customers joining an existing workspace can use the dedicated{" "}
                <Link
                  className="font-medium text-indigo-700 hover:underline"
                  to="/register/customer"
                >
                  customer registration
                </Link>
                .
              </p>
            </div>
            <ProductPreview />
          </div>
        </section>

        <section id="capabilities" className="scroll-mt-20 py-16 sm:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold text-indigo-700">
                One connected support workspace
              </p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
                The tools required to move support forward.
              </h2>
              <p className="mt-4 text-base leading-7 text-slate-600">
                Every capability below is part of the implemented product and
                follows workspace-scoped authorization.
              </p>
            </div>
            <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {capabilities.map((capability) => (
                <article
                  className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
                  key={capability.title}
                >
                  <span className="flex size-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
                    <CapabilityIcon name={capability.icon} />
                  </span>
                  <h3 className="mt-5 text-base font-semibold">
                    {capability.title}
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    {capability.description}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="border-y border-slate-200 bg-slate-50 py-16 sm:py-20">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:items-center lg:px-8">
            <div>
              <p className="text-sm font-semibold text-indigo-700">
                Built around clear responsibilities
              </p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight">
                The right view for every participant.
              </h2>
              <p className="mt-4 leading-7 text-slate-600">
                Admins manage the workspace, Agents focus on assigned tickets,
                and Customers see only their own support activity. Access is
                enforced by the server, not hidden by presentation alone.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                [
                  "Admin",
                  "Workspace oversight, team settings, SLA, and analytics",
                ],
                [
                  "Agent",
                  "Assigned workload, conversations, and internal collaboration",
                ],
                [
                  "Customer",
                  "Personal tickets, public replies, knowledge, and feedback",
                ],
              ].map(([role, description]) => (
                <div
                  className="rounded-xl border border-slate-200 bg-white p-5"
                  key={role}
                >
                  <p className="text-sm font-semibold text-slate-950">{role}</p>
                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    {description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="py-16 sm:py-20">
          <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
            <div className="rounded-2xl bg-slate-950 px-6 py-10 text-center text-white shadow-xl sm:px-12 sm:py-14">
              <h2 className="text-3xl font-semibold tracking-tight">
                Bring your support work into one secure workspace.
              </h2>
              <p className="mx-auto mt-4 max-w-2xl text-sm leading-6 text-slate-300 sm:text-base">
                Create an Admin account, verify your email, and set up your
                workspace through the guided onboarding flow.
              </p>
              <Link
                className="ui-focus mt-7 inline-flex min-h-11 items-center rounded-lg bg-white px-5 text-sm font-semibold text-slate-950 hover:bg-slate-100"
                to="/register/admin"
              >
                Create your workspace
              </Link>
            </div>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}

function ProductPreview() {
  return (
    <div
      aria-label="SupportDesk interface preview"
      className="relative min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl shadow-slate-300/50"
    >
      <div className="grid min-h-[25rem] grid-cols-[4.5rem_1fr] overflow-hidden rounded-xl border border-slate-200 bg-slate-50 sm:grid-cols-[10rem_1fr]">
        <div className="border-r border-slate-200 bg-white p-3">
          <div className="mb-5 flex items-center gap-2">
            <span className="size-7 rounded-lg bg-indigo-600" />
            <span className="hidden text-xs font-bold sm:block">
              SupportDesk
            </span>
          </div>
          {["Overview", "Tickets", "Knowledge", "Notifications"].map(
            (item, index) => (
              <div
                className={`mb-2 rounded-md px-2 py-2 text-[10px] font-medium ${index === 1 ? "bg-indigo-50 text-indigo-700" : "text-slate-500"}`}
                key={item}
              >
                <span className="sm:hidden">{item.slice(0, 1)}</span>
                <span className="hidden sm:inline">{item}</span>
              </div>
            ),
          )}
        </div>
        <div className="min-w-0 p-4 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-indigo-600">
                Ticket workspace
              </p>
              <p className="mt-1 text-lg font-semibold">Resolve with context</p>
            </div>
            <span className="rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-700">
              In progress
            </span>
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            {["Priority", "Assignment", "SLA status"].map((label) => (
              <div className="rounded-lg border bg-white p-3" key={label}>
                <p className="text-[10px] text-slate-500">{label}</p>
                <div className="mt-2 h-2 w-12 rounded bg-slate-200" />
              </div>
            ))}
          </div>
          <div className="mt-4 rounded-xl border bg-white p-4">
            <p className="text-xs font-semibold">Conversation</p>
            <div className="mt-4 space-y-3">
              <div className="mr-8 rounded-lg bg-slate-100 p-3">
                <div className="h-2 w-20 rounded bg-slate-300" />
                <div className="mt-2 h-2 w-full rounded bg-slate-200" />
              </div>
              <div className="ml-8 rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="text-[10px] font-semibold text-amber-800">
                  Internal note
                </p>
                <div className="mt-2 h-2 w-4/5 rounded bg-amber-200" />
              </div>
              <div className="h-16 rounded-lg border border-dashed border-slate-300 bg-slate-50" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function AuthLayout({
  title,
  description,
  children,
  footer,
  asideTitle = "Support work deserves a focused workspace.",
}: {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
  asideTitle?: string;
}) {
  return (
    <main className="grid min-h-screen bg-slate-50 lg:grid-cols-[minmax(20rem,0.8fr)_minmax(32rem,1.2fr)]">
      <aside className="hidden bg-slate-950 p-10 text-white lg:flex lg:flex-col lg:justify-between xl:p-14">
        <Brand inverse />
        <div className="max-w-md">
          <p className="text-sm font-semibold text-indigo-300">
            Secure customer support operations
          </p>
          <h2 className="mt-3 text-4xl font-semibold leading-tight tracking-tight">
            {asideTitle}
          </h2>
          <p className="mt-5 leading-7 text-slate-300">
            Role-aware access, workspace isolation, private collaboration, and a
            complete view of every support conversation.
          </p>
        </div>
        <p className="text-xs text-slate-500">
          SupportDesk · Workspace-scoped by design
        </p>
      </aside>
      <div className="flex min-h-screen flex-col">
        <div className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6 lg:hidden">
          <Brand />
          <Link
            className="ui-focus rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            to="/"
          >
            Back home
          </Link>
        </div>
        <div className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6 lg:px-10">
          <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-lg shadow-slate-200/60 sm:p-8">
            <div className="hidden lg:block">
              <Link
                className="ui-focus text-sm font-medium text-slate-500 hover:text-slate-900"
                to="/"
              >
                ← Back to SupportDesk
              </Link>
            </div>
            <div className="mt-1 lg:mt-7">
              <h1 className="text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
                {title}
              </h1>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                {description}
              </p>
            </div>
            <div className="mt-7">{children}</div>
            {footer && (
              <div className="mt-7 border-t border-slate-100 pt-5 text-center text-sm text-slate-600">
                {footer}
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}

function FormField({
  name,
  label,
  type = "text",
  autoComplete,
  helper,
  placeholder,
  required = true,
  minLength,
  maxLength,
}: {
  name: string;
  label: string;
  type?: string;
  autoComplete?: string;
  helper?: string;
  placeholder?: string;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
}) {
  const descriptionId = helper ? `${name}-description` : undefined;
  return (
    <div>
      <label
        className="block text-sm font-semibold text-slate-700"
        htmlFor={name}
      >
        {label}
      </label>
      <input
        aria-describedby={descriptionId}
        autoComplete={autoComplete}
        className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-normal text-slate-950 shadow-sm placeholder:text-slate-400 hover:border-slate-400 focus:border-indigo-500"
        id={name}
        maxLength={maxLength}
        minLength={minLength}
        name={name}
        placeholder={placeholder}
        required={required}
        type={type}
      />
      {helper && (
        <span
          className="mt-1.5 block text-xs font-normal leading-5 text-slate-500"
          id={descriptionId}
        >
          {helper}
        </span>
      )}
    </div>
  );
}

function PasswordInput({
  name = "password",
  label = "Password",
  autoComplete,
  helper,
  onValue,
  required = true,
}: {
  name?: string;
  label?: string;
  autoComplete?: string;
  helper?: string;
  onValue?: (value: string) => void;
  required?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <label
        className="block text-sm font-semibold text-slate-700"
        htmlFor={name}
      >
        {label}
      </label>
      <span className="relative mt-1.5 block">
        <input
          autoComplete={autoComplete}
          className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 pr-16 text-sm font-normal text-slate-950 shadow-sm hover:border-slate-400 focus:border-indigo-500"
          id={name}
          minLength={name === "password" ? 1 : undefined}
          name={name}
          onChange={(event) => onValue?.(event.target.value)}
          required={required}
          type={visible ? "text" : "password"}
        />
        <button
          aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
          className="ui-focus absolute inset-y-1 right-1 rounded-md px-2.5 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          onClick={() => setVisible((value) => !value)}
          type="button"
        >
          {visible ? "Hide" : "Show"}
        </button>
      </span>
      {helper && (
        <span className="mt-1.5 block text-xs font-normal leading-5 text-slate-500">
          {helper}
        </span>
      )}
    </div>
  );
}

function PasswordRequirements({ password }: { password: string }) {
  const requirements = [
    ["At least 10 characters", password.length >= 10],
    ["Uppercase letter", /[A-Z]/.test(password)],
    ["Lowercase letter", /[a-z]/.test(password)],
    ["Number", /\d/.test(password)],
  ] as const;
  return (
    <div aria-label="Password requirements" className="grid grid-cols-2 gap-2">
      {requirements.map(([label, met]) => (
        <p
          className={`flex items-center gap-1.5 text-xs ${met ? "text-emerald-700" : "text-slate-500"}`}
          key={label}
        >
          <span aria-hidden="true">{met ? "✓" : "○"}</span>
          {label}
        </p>
      ))}
    </div>
  );
}

function AuthAlert({
  children,
  tone = "error",
}: {
  children: ReactNode;
  tone?: "error" | "success" | "info";
}) {
  const tones = {
    error: "border-red-200 bg-red-50 text-red-800",
    success: "border-emerald-200 bg-emerald-50 text-emerald-800",
    info: "border-blue-200 bg-blue-50 text-blue-800",
  };
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-lg border p-3 text-sm leading-6 ${tones[tone]}`}
    >
      {children}
    </div>
  );
}

function SubmitButton({
  busy,
  children,
}: {
  busy: boolean;
  children: ReactNode;
}) {
  return (
    <button
      className="ui-focus inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
      disabled={busy}
    >
      {busy && (
        <span
          aria-hidden="true"
          className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white motion-reduce:animate-none"
        />
      )}
      {busy ? "Please wait…" : children}
    </button>
  );
}

function DevelopmentAction({ url }: { url?: string }) {
  if (!url) return null;
  let safeUrl: URL;
  try {
    safeUrl = new URL(url);
  } catch {
    return null;
  }
  if (safeUrl.origin !== window.location.origin) return null;
  return (
    <a
      className="ui-focus mt-3 inline-flex min-h-10 items-center rounded-lg border border-emerald-300 bg-white px-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-50"
      href={safeUrl.toString()}
    >
      Continue with development link
    </a>
  );
}

function useSubmission(
  handler: (values: Record<string, string>) => Promise<Outcome>,
) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [outcome, setOutcome] = useState<Outcome>();
  const busyRef = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    setOutcome(undefined);
    try {
      setOutcome(
        await handler(
          Object.fromEntries(new FormData(event.currentTarget)) as Record<
            string,
            string
          >,
        ),
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Request failed.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  return { busy, error, outcome, submit, setError };
}

export function Login() {
  const navigate = useNavigate();
  const form = useSubmission(async (values) => {
    await api("/auth/login", {
      method: "POST",
      body: JSON.stringify(values),
    });
    navigate("/app");
    return { message: "Signed in." };
  });
  return (
    <AuthLayout
      title="Welcome back"
      description="Sign in to continue to your SupportDesk workspaces."
      footer={
        <>
          New to SupportDesk?{" "}
          <Link className="font-semibold text-indigo-700" to="/register/admin">
            Create an Admin account
          </Link>
        </>
      }
    >
      <form className="space-y-5" onSubmit={form.submit}>
        <FormField
          autoComplete="email"
          label="Email address"
          name="email"
          placeholder="you@company.com"
          type="email"
        />
        <div>
          <div className="mb-1 flex justify-end">
            <Link
              className="text-xs font-semibold text-indigo-700 hover:underline"
              to="/forgot-password"
            >
              Forgot password?
            </Link>
          </div>
          <PasswordInput autoComplete="current-password" />
        </div>
        {form.error && <AuthAlert>{form.error}</AuthAlert>}
        <SubmitButton busy={form.busy}>Sign in</SubmitButton>
      </form>
      <p className="mt-5 text-center text-xs text-slate-500">
        Need another verification email?{" "}
        <Link
          className="font-semibold text-indigo-700"
          to="/resend-verification"
        >
          Resend verification
        </Link>
      </p>
    </AuthLayout>
  );
}

export function Register({ customer = false }: { customer?: boolean }) {
  const [passwordValue, setPasswordValue] = useState("");
  const form = useSubmission(async (values) =>
    api<Outcome>(
      customer ? "/auth/customer/register" : "/auth/admin/register",
      {
        method: "POST",
        body: JSON.stringify(values),
      },
    ),
  );
  const title = customer
    ? "Join a support workspace"
    : "Create your Admin account";
  const description = customer
    ? "Register as a Customer using the slug supplied by your support team."
    : "Start with a verified account, then create your SupportDesk workspace.";
  return (
    <AuthLayout
      asideTitle={
        customer
          ? "Get help in the workspace that supports you."
          : "Set up a secure support operation from the start."
      }
      title={title}
      description={description}
      footer={
        <>
          Already have an account?{" "}
          <Link className="font-semibold text-indigo-700" to="/login">
            Sign in
          </Link>
        </>
      }
    >
      {form.outcome ? (
        <div className="space-y-4">
          <AuthAlert tone="success">
            <strong className="block">
              Check your verification instructions
            </strong>
            <span>{form.outcome.message}</span>
            <DevelopmentAction url={form.outcome.developmentPreview} />
          </AuthAlert>
          <p className="text-sm leading-6 text-slate-600">
            Verification links expire after 24 hours. If the message does not
            arrive, request a new one from the resend-verification page.
          </p>
          <Link
            className="ui-focus inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50"
            to="/login"
          >
            Return to sign in
          </Link>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={form.submit}>
          {customer && (
            <FormField
              helper="Use the lowercase workspace slug shared by your support team."
              label="Workspace slug"
              name="workspaceSlug"
              placeholder="your-workspace"
            />
          )}
          <FormField
            autoComplete="name"
            label="Full name"
            maxLength={100}
            minLength={2}
            name="name"
            placeholder="Your name"
          />
          <FormField
            autoComplete="email"
            label="Email address"
            maxLength={254}
            name="email"
            placeholder="you@company.com"
            type="email"
          />
          <PasswordInput
            autoComplete="new-password"
            onValue={setPasswordValue}
          />
          <PasswordRequirements password={passwordValue} />
          {form.error && <AuthAlert>{form.error}</AuthAlert>}
          <SubmitButton busy={form.busy}>
            {customer ? "Register as Customer" : "Create Admin account"}
          </SubmitButton>
          <p className="text-center text-xs leading-5 text-slate-500">
            {customer
              ? "Access is created only for the workspace identified above."
              : "You will verify your email before creating a workspace."}
          </p>
        </form>
      )}
    </AuthLayout>
  );
}

export function TokenAction({ kind }: { kind: "verify" | "reset" | "invite" }) {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [passwordValue, setPasswordValue] = useState("");
  const configuration = {
    verify: {
      title: "Verify your email",
      description: "Confirm your email address to continue onboarding.",
      action: "Verify email",
    },
    reset: {
      title: "Choose a new password",
      description: "Use a strong password that you have not used elsewhere.",
      action: "Reset password",
    },
    invite: {
      title: "Accept your invitation",
      description:
        "Sign in first if you already have an account, or complete your profile below.",
      action: "Accept invitation",
    },
  }[kind];
  const form = useSubmission(async (values) => ({
    message: (
      await api<{ message: string }>(
        kind === "verify"
          ? "/auth/email/verify"
          : kind === "reset"
            ? "/auth/password/reset"
            : "/invitations/accept",
        { method: "POST", body: JSON.stringify(values) },
      )
    ).message,
  }));
  const missingToken = token.length < 20;
  return (
    <AuthLayout
      title={configuration.title}
      description={configuration.description}
    >
      {missingToken ? (
        <div className="space-y-4">
          <AuthAlert>
            This link is incomplete. Request a new link instead of editing the
            URL.
          </AuthAlert>
          <Link
            className="ui-focus inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-indigo-600 text-sm font-semibold text-white"
            to={
              kind === "reset"
                ? "/forgot-password"
                : kind === "verify"
                  ? "/resend-verification"
                  : "/login"
            }
          >
            {kind === "reset"
              ? "Request password reset"
              : kind === "verify"
                ? "Resend verification"
                : "Go to sign in"}
          </Link>
        </div>
      ) : form.outcome ? (
        <div className="space-y-4">
          <AuthAlert tone="success">
            <strong className="block">Completed successfully</strong>
            {form.outcome.message}
          </AuthAlert>
          <Link
            className="ui-focus inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-indigo-600 text-sm font-semibold text-white hover:bg-indigo-700"
            to="/login"
          >
            Continue to sign in
          </Link>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={form.submit}>
          <input name="token" type="hidden" value={token} />
          {kind === "reset" && (
            <>
              <PasswordInput
                autoComplete="new-password"
                label="New password"
                onValue={setPasswordValue}
              />
              <PasswordRequirements password={passwordValue} />
            </>
          )}
          {kind === "invite" && (
            <>
              <AuthAlert tone="info">
                Existing users should sign in before reopening the invitation
                link. New users can complete their profile below.
              </AuthAlert>
              <FormField
                label="Full name for a new account"
                name="name"
                required={false}
              />
              <PasswordInput
                autoComplete="new-password"
                helper="Required only when the invitation creates a new account."
                onValue={setPasswordValue}
                required={false}
              />
              {passwordValue && (
                <PasswordRequirements password={passwordValue} />
              )}
            </>
          )}
          {form.error && <AuthAlert>{form.error}</AuthAlert>}
          <SubmitButton busy={form.busy}>{configuration.action}</SubmitButton>
        </form>
      )}
    </AuthLayout>
  );
}

export function Recovery({ forgot = false }: { forgot?: boolean }) {
  const form = useSubmission((values) =>
    api<Outcome>(forgot ? "/auth/password/forgot" : "/auth/email/resend", {
      method: "POST",
      body: JSON.stringify(values),
    }),
  );
  return (
    <AuthLayout
      title={forgot ? "Reset your password" : "Resend verification"}
      description={
        forgot
          ? "Enter your email and we will send reset instructions when the account is eligible."
          : "Request a fresh verification link for an eligible unverified account."
      }
      footer={
        <Link className="font-semibold text-indigo-700" to="/login">
          Return to sign in
        </Link>
      }
    >
      {form.outcome ? (
        <AuthAlert tone="success">
          <strong className="block">Request received</strong>
          <span>{form.outcome.message}</span>
          <DevelopmentAction url={form.outcome.developmentPreview} />
        </AuthAlert>
      ) : (
        <form className="space-y-5" onSubmit={form.submit}>
          <FormField
            autoComplete="email"
            label="Email address"
            name="email"
            placeholder="you@company.com"
            type="email"
          />
          {form.error && <AuthAlert>{form.error}</AuthAlert>}
          <SubmitButton busy={form.busy}>Send instructions</SubmitButton>
          <p className="text-xs leading-5 text-slate-500">
            For privacy, the response is the same whether or not an eligible
            account exists.
          </p>
        </form>
      )}
    </AuthLayout>
  );
}

export function WorkspaceSelector() {
  const [session, setSession] = useState<ShellSession | null>();
  useEffect(() => {
    api<ShellSession>("/auth/session")
      .then(setSession)
      .catch(() => setSession(null));
  }, []);
  if (session === undefined)
    return (
      <OnboardingLayout title="Loading your workspaces">
        <div
          aria-label="Loading workspaces"
          className="grid gap-4 sm:grid-cols-2"
        >
          {[0, 1].map((item) => (
            <div
              className="h-32 animate-pulse rounded-xl bg-slate-200 motion-reduce:animate-none"
              key={item}
            />
          ))}
        </div>
      </OnboardingLayout>
    );
  if (session === null) return <Navigate replace to="/login" />;
  return (
    <OnboardingLayout
      title={`Welcome, ${session.user.name}`}
      description="Choose a workspace to continue or create a new workspace if your verified account is eligible."
      action={
        <Link
          className="ui-focus inline-flex min-h-11 items-center justify-center rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700"
          to="/workspaces/new"
        >
          Create workspace
        </Link>
      }
    >
      {!session.user.emailVerified && (
        <div className="mb-6">
          <AuthAlert tone="info">
            Verify your email before creating a workspace. You can still open
            workspaces where you already have active access.
          </AuthAlert>
        </div>
      )}
      {session.memberships.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {session.memberships.map((membership) => {
            const identifier = String(membership.workspaceId);
            return (
              <Link
                className="ui-focus group rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition-colors hover:border-indigo-300 hover:bg-indigo-50/30"
                key={`${identifier}-${membership.role}`}
                to={`/workspaces/${identifier}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="flex size-10 items-center justify-center rounded-lg bg-indigo-100 font-bold text-indigo-700">
                    W
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold capitalize text-slate-700">
                    {membership.role}
                  </span>
                </div>
                <h2 className="mt-5 text-sm font-semibold text-slate-950">
                  Workspace{" "}
                  {identifier.length > 12 ? identifier.slice(-6) : identifier}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Open your {membership.role} workspace
                </p>
                <span className="mt-5 inline-flex text-sm font-semibold text-indigo-700">
                  Continue →
                </span>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
            <CapabilityIcon name="team" />
          </span>
          <h2 className="mt-4 text-base font-semibold">No workspaces yet</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-600">
            Create a workspace as an Admin, register for an existing customer
            workspace, or accept an Agent invitation.
          </p>
        </div>
      )}
    </OnboardingLayout>
  );
}

export function WorkspaceCreate() {
  const navigate = useNavigate();
  const form = useSubmission(async (values) => {
    const result = await api<{ workspace: { id: string } }>("/workspaces", {
      method: "POST",
      body: JSON.stringify(values),
    });
    navigate(`/workspaces/${result.workspace.id}`);
    return { message: "Workspace created." };
  });
  return (
    <OnboardingLayout
      title="Create a workspace"
      description="Set the workspace identity used by your support team and customers."
    >
      <div className="mx-auto max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <form className="space-y-5" onSubmit={form.submit}>
          <FormField
            helper="Use the organization or support team name customers will recognize."
            label="Workspace name"
            maxLength={100}
            minLength={2}
            name="name"
            placeholder="Acme Support"
          />
          <FormField
            helper="Lowercase letters, numbers, and single hyphens only. This identifies the workspace during customer registration."
            label="Workspace slug"
            maxLength={63}
            minLength={3}
            name="slug"
            placeholder="acme-support"
          />
          {form.error && <AuthAlert>{form.error}</AuthAlert>}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Link
              className="ui-focus inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              to="/app"
            >
              Cancel
            </Link>
            <div className="sm:w-44">
              <SubmitButton busy={form.busy}>Create workspace</SubmitButton>
            </div>
          </div>
        </form>
      </div>
    </OnboardingLayout>
  );
}

function OnboardingLayout({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-950">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Brand />
          <Link
            className="ui-focus rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            to="/login"
          >
            Sign in
          </Link>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-700">
              Workspace onboarding
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">
              {title}
            </h1>
            {description && (
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
                {description}
              </p>
            )}
          </div>
          {action}
        </header>
        {children}
      </div>
    </main>
  );
}

function MenuIcon({ open }: { open: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      {open ? (
        <path d="m6 6 12 12M18 6 6 18" />
      ) : (
        <path d="M4 7h16M4 12h16M4 17h16" />
      )}
    </svg>
  );
}

function CapabilityIcon({ name }: { name: string }) {
  const path = {
    ticket: "M5 5h14v4a3 3 0 0 0 0 6v4H5v-4a3 3 0 0 0 0-6V5Z",
    team: "M3 20a6 6 0 0 1 12 0M6 8a3 3 0 1 0 6 0 3 3 0 0 0-6 0Zm9 7a5 5 0 0 1 6 5m-6-9a2 2 0 1 0 4 0 2 2 0 0 0-4 0Z",
    book: "M4 5.5A3.5 3.5 0 0 1 7.5 2H11v17H7.5A3.5 3.5 0 0 0 4 22V5.5ZM20 5.5A3.5 3.5 0 0 0 16.5 2H13v17h3.5A3.5 3.5 0 0 1 20 22V5.5Z",
    clock: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
    chart: "M4 20V10m6 10V4m6 16v-7m4 7H2",
    signal: "M5 12a7 7 0 0 1 14 0M8 15a4 4 0 0 1 8 0m-4 4h.01",
  }[name];
  return (
    <svg
      aria-hidden="true"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
    >
      <path d={path} />
    </svg>
  );
}
