import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { api } from "./api";
import {
  Landing,
  Login,
  Recovery,
  Register,
  TokenAction,
  WorkspaceCreate,
  WorkspaceSelector,
} from "./PublicExperience";

vi.mock("./api", () => ({ api: vi.fn() }));
const apiMock = vi.mocked(api);

function Location() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname}</output>;
}

function renderAt(element: React.ReactNode, route = "/") {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <Routes>
        <Route
          path="*"
          element={
            <>
              {element}
              <Location />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  apiMock.mockReset();
});

describe("public landing page", () => {
  it("uses only real routes and supports the mobile navigation", async () => {
    const user = userEvent.setup();
    renderAt(<Landing />);
    expect(
      screen.getByRole("heading", {
        name: "Customer support, organized around the work.",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("link", { name: "Create workspace" })[0],
    ).toHaveAttribute("href", "/register/admin");
    expect(screen.getAllByRole("link", { name: "Sign in" })[0]).toHaveAttribute(
      "href",
      "/login",
    );
    await user.click(screen.getByRole("button", { name: "Open navigation" }));
    expect(
      screen.getByRole("navigation", { name: "Mobile public navigation" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close navigation" }));
    expect(
      screen.queryByRole("navigation", { name: "Mobile public navigation" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(`© ${new Date().getFullYear()} SupportDesk.`),
    ).toBeInTheDocument();
  }, 10_000);
});

describe("login", () => {
  it("validates required fields and exposes password visibility without submitting", async () => {
    const user = userEvent.setup();
    renderAt(<Login />, "/login");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(apiMock).not.toHaveBeenCalled();
    const password = screen.getByLabelText("Password");
    expect(password).toHaveAttribute("type", "password");
    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(password).toHaveAttribute("type", "text");
  });

  it("shows exact API errors and prevents repeated pending submissions", async () => {
    const user = userEvent.setup();
    let rejectRequest: (error: Error) => void = () => undefined;
    apiMock.mockReturnValue(
      new Promise((_, reject) => {
        rejectRequest = reject;
      }),
    );
    renderAt(<Login />, "/login");
    await user.type(
      screen.getByLabelText("Email address"),
      "user@example.test",
    );
    await user.type(screen.getByLabelText("Password"), "WrongPassword123");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByRole("button", { name: "Please wait…" })).toBeDisabled();
    expect(apiMock).toHaveBeenCalledOnce();
    rejectRequest(new Error("Email or password is incorrect."));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Email or password is incorrect.",
    );
  });

  it("preserves the login payload and redirects to the workspace selector", async () => {
    const user = userEvent.setup();
    apiMock.mockResolvedValue({});
    renderAt(<Login />, "/login");
    await user.type(
      screen.getByLabelText("Email address"),
      "admin@example.test",
    );
    await user.type(screen.getByLabelText("Password"), "StrongPassword123");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent("/app"),
    );
    expect(apiMock).toHaveBeenCalledWith("/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: "admin@example.test",
        password: "StrongPassword123",
      }),
    });
  });
});

describe("registration", () => {
  it("submits Admin registration and presents the development action without visible tokens", async () => {
    const user = userEvent.setup();
    const preview = `${window.location.origin}/verify-email?token=${"a".repeat(32)}`;
    apiMock.mockResolvedValue({
      message: "Registration succeeded. Verify your email to continue.",
      developmentPreview: preview,
    });
    renderAt(<Register />, "/register/admin");
    await user.type(screen.getByLabelText("Full name"), "Admin User");
    await user.type(
      screen.getByLabelText("Email address"),
      "admin@example.test",
    );
    await user.type(screen.getByLabelText("Password"), "StrongPassword123");
    await user.click(
      screen.getByRole("button", { name: "Create Admin account" }),
    );
    expect(
      await screen.findByText("Check your verification instructions"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/token=/)).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Continue with development link" }),
    ).toHaveAttribute("href", preview);
    expect(apiMock).toHaveBeenCalledWith(
      "/auth/admin/register",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("shows a safe Admin verification-email delivery failure", async () => {
    const user = userEvent.setup();
    apiMock.mockRejectedValue(
      new Error(
        "Verification email could not be sent. Please try again later.",
      ),
    );
    renderAt(<Register />, "/register/admin");
    await user.type(screen.getByLabelText("Full name"), "Admin User");
    await user.type(
      screen.getByLabelText("Email address"),
      "admin@example.test",
    );
    await user.type(screen.getByLabelText("Password"), "StrongPassword123");
    await user.click(
      screen.getByRole("button", { name: "Create Admin account" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Verification email could not be sent. Please try again later.",
    );
  });

  it("preserves Customer workspace registration and displays server errors", async () => {
    const user = userEvent.setup();
    apiMock.mockRejectedValue(new Error("Workspace not found."));
    renderAt(<Register customer />, "/register/customer");
    await user.type(
      screen.getByLabelText("Workspace slug"),
      "missing-workspace",
    );
    await user.type(screen.getByLabelText("Full name"), "Customer User");
    await user.type(
      screen.getByLabelText("Email address"),
      "customer@example.test",
    );
    await user.type(screen.getByLabelText("Password"), "CustomerPass123");
    await user.click(
      screen.getByRole("button", { name: "Register as Customer" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Workspace not found.",
    );
    expect(apiMock).toHaveBeenCalledWith(
      "/auth/customer/register",
      expect.objectContaining({
        body: JSON.stringify({
          workspaceSlug: "missing-workspace",
          name: "Customer User",
          email: "customer@example.test",
          password: "CustomerPass123",
        }),
      }),
    );
  });

  it("presents a same-origin Customer development verification link", async () => {
    const user = userEvent.setup();
    const preview = `${window.location.origin}/verify-email?token=${"c".repeat(32)}`;
    apiMock.mockResolvedValue({
      message: "Verify your email to activate customer access.",
      developmentPreview: preview,
    });
    renderAt(<Register customer />, "/register/customer");
    await user.type(screen.getByLabelText("Workspace slug"), "tech-support");
    await user.type(screen.getByLabelText("Full name"), "Customer User");
    await user.type(
      screen.getByLabelText("Email address"),
      "customer@example.test",
    );
    await user.type(screen.getByLabelText("Password"), "CustomerPass123");
    await user.click(
      screen.getByRole("button", { name: "Register as Customer" }),
    );
    expect(
      await screen.findByRole("link", {
        name: "Continue with development link",
      }),
    ).toHaveAttribute("href", preview);
    expect(screen.queryByText(/token=/)).not.toBeInTheDocument();
  });

  it("shows a safe Customer verification-email delivery failure", async () => {
    const user = userEvent.setup();
    apiMock.mockRejectedValue(
      new Error(
        "Verification email could not be sent. Please try again later.",
      ),
    );
    renderAt(<Register customer />, "/register/customer");
    await user.type(screen.getByLabelText("Workspace slug"), "tech-support");
    await user.type(screen.getByLabelText("Full name"), "Customer User");
    await user.type(
      screen.getByLabelText("Email address"),
      "customer@example.test",
    );
    await user.type(screen.getByLabelText("Password"), "CustomerPass123");
    await user.click(
      screen.getByRole("button", { name: "Register as Customer" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Verification email could not be sent. Please try again later.",
    );
  });
});

describe("verification, recovery, and invitations", () => {
  it("fails safely when a verification token is missing", async () => {
    renderAt(<TokenAction kind="verify" />, "/verify-email");
    expect(screen.getByRole("alert")).toHaveTextContent("link is incomplete");
    expect(
      screen.getByRole("link", { name: "Resend verification" }),
    ).toHaveAttribute("href", "/resend-verification");
    expect(apiMock).not.toHaveBeenCalled();
  });

  it("verifies a valid token and presents the sign-in action", async () => {
    const user = userEvent.setup();
    const token = "v".repeat(32);
    apiMock.mockResolvedValue({ message: "Email verified." });
    renderAt(<TokenAction kind="verify" />, `/verify-email?token=${token}`);
    await user.click(screen.getByRole("button", { name: "Verify email" }));
    expect(
      await screen.findByText("Completed successfully"),
    ).toBeInTheDocument();
    expect(apiMock).toHaveBeenCalledWith("/auth/email/verify", {
      method: "POST",
      body: JSON.stringify({ token }),
    });
  });

  it("shows invalid or reused token errors without hiding server semantics", async () => {
    const user = userEvent.setup();
    apiMock.mockRejectedValue(
      new Error("The verification token is invalid or expired."),
    );
    renderAt(
      <TokenAction kind="verify" />,
      `/verify-email?token=${"x".repeat(32)}`,
    );
    await user.click(screen.getByRole("button", { name: "Verify email" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "invalid or expired",
    );
  });

  it("preserves account-enumeration-safe recovery responses", async () => {
    const user = userEvent.setup();
    apiMock.mockResolvedValue({
      message:
        "If an account exists, password reset instructions have been sent.",
    });
    renderAt(<Recovery forgot />, "/forgot-password");
    await user.type(
      screen.getByLabelText("Email address"),
      "unknown@example.test",
    );
    await user.click(screen.getByRole("button", { name: "Send instructions" }));
    expect(await screen.findByText("Request received")).toBeInTheDocument();
    expect(screen.getByText(/If an account exists/)).toBeInTheDocument();
  });

  it("submits reset password and invitation payloads through existing endpoints", async () => {
    const user = userEvent.setup();
    const token = "r".repeat(32);
    apiMock.mockResolvedValue({ message: "Password reset succeeded." });
    const view = renderAt(
      <TokenAction kind="reset" />,
      `/reset-password?token=${token}`,
    );
    await user.type(screen.getByLabelText("New password"), "NewPassword123");
    await user.click(screen.getByRole("button", { name: "Reset password" }));
    expect(apiMock).toHaveBeenCalledWith("/auth/password/reset", {
      method: "POST",
      body: JSON.stringify({ token, password: "NewPassword123" }),
    });
    view.unmount();
    apiMock.mockReset();
    apiMock.mockResolvedValue({ message: "Invitation accepted." });
    renderAt(<TokenAction kind="invite" />, `/invite/accept?token=${token}`);
    await user.type(
      screen.getByLabelText("Full name for a new account"),
      "Invited Agent",
    );
    await user.type(screen.getByLabelText("Password"), "AgentPassword123");
    await user.click(screen.getByRole("button", { name: "Accept invitation" }));
    expect(apiMock).toHaveBeenCalledWith("/invitations/accept", {
      method: "POST",
      body: JSON.stringify({
        token,
        name: "Invited Agent",
        password: "AgentPassword123",
      }),
    });
  });
});

describe("workspace onboarding", () => {
  it("renders actual memberships and their roles", async () => {
    apiMock.mockResolvedValue({
      user: { name: "Admin User", emailVerified: true },
      memberships: [
        { workspaceId: "workspace-1", role: "admin" },
        { workspaceId: "workspace-2", role: "agent" },
      ],
    });
    renderAt(<WorkspaceSelector />, "/app");
    expect(screen.getByLabelText("Loading workspaces")).toBeInTheDocument();
    expect(await screen.findByText("Welcome, Admin User")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Workspace workspace-1/ }),
    ).toHaveAttribute("href", "/workspaces/workspace-1");
    expect(screen.getByText("agent")).toBeInTheDocument();
  });

  it("renders the no-workspace and unverified states", async () => {
    apiMock.mockResolvedValue({
      user: { name: "New User", emailVerified: false },
      memberships: [],
    });
    renderAt(<WorkspaceSelector />, "/app");
    expect(await screen.findByText("No workspaces yet")).toBeInTheDocument();
    expect(screen.getByText(/Verify your email before/)).toBeInTheDocument();
  });

  it("preserves workspace creation payload, errors, and redirect", async () => {
    const user = userEvent.setup();
    apiMock
      .mockRejectedValueOnce(new Error("Slug is already in use."))
      .mockResolvedValueOnce({ workspace: { id: "workspace-new" } });
    renderAt(<WorkspaceCreate />, "/workspaces/new");
    await user.type(screen.getByLabelText("Workspace name"), "QA Support");
    await user.type(screen.getByLabelText("Workspace slug"), "qa-support");
    await user.click(screen.getByRole("button", { name: "Create workspace" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Slug is already in use.",
    );
    await user.click(screen.getByRole("button", { name: "Create workspace" }));
    await waitFor(() =>
      expect(screen.getByTestId("location")).toHaveTextContent(
        "/workspaces/workspace-new",
      ),
    );
    expect(apiMock).toHaveBeenLastCalledWith("/workspaces", {
      method: "POST",
      body: JSON.stringify({ name: "QA Support", slug: "qa-support" }),
    });
  });
});
