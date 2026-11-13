# SupportDesk --- Implementation Plan

**Version:** 1.0\
**Status:** Draft for user review --- not approved for implementation

## 1. Delivery strategy

Build and deploy a reliable core product first. Advanced capabilities
follow only after the core release is usable, tested and deployed.

Implementation is phase-gated: - Work on one phase or coherent module at
a time. - Agree on acceptance criteria before implementation. - Keep
changes focused and avoid speculative abstractions. - Run relevant tests
after each meaningful change. - Do not stage, commit or push without
explicit user approval. - Do not start coding until all six
specification documents are approved.

## 2. Release boundaries

### Core release (initial deployment)

-   Monorepo and environment foundation.
-   Authentication and session management.
-   Workspace creation and tenant isolation.
-   Agent invitations and membership management.
-   Customer portal registration.
-   Ticket creation, listing, detail, assignment and status.
-   Public replies and internal notes.
-   Bounded REST polling.
-   Basic role-specific dashboards.
-   In-app notifications.
-   Core automated tests.
-   Production deployment and demo data.

### Post-launch enhancements

-   Attachments.
-   Transactional email notifications.
-   SLA policies and reliable background processing.
-   Richer analytics and CSV export.
-   Tags, saved views and configurable categories.
-   Socket.IO.
-   Workspace branding and operating hours.

### Future candidates

-   Billing and subscriptions.
-   External channel integrations.
-   Knowledge base.
-   Workflow automation.
-   AI-assisted categorization/reply suggestions.
-   SSO and native mobile apps.

## 3. Phase 0 --- Foundation

Deliverables: - Repository and workspace package setup. - React/Vite
client and Express/TypeScript server. - Shared TypeScript configuration
where useful. - Environment variable validation. - MongoDB Atlas
connection and health/readiness behavior. - Lint, formatting and test
commands. - Minimal CI checks. - `.env.example` files and setup
documentation.

Acceptance criteria: - Client and server start independently. - API
connects to the intended Atlas development database. - Missing/invalid
environment configuration fails clearly. - No Docker or local PostgreSQL
dependency. - Lint, typecheck, tests and production builds pass. - No
secrets are committed.

## 4. Phase 1 --- Identity and workspace

Tasks: - User model and password hashing. - Registration, login, logout
and session validation. - Secure cookie, CORS and CSRF configuration. -
Email verification and password reset token lifecycle. - Workspace
creation and slug uniqueness. - Membership model and active membership
checks. - Admin-only agent invitations. - Invitation acceptance and
expiry/revocation. - Customer registration under workspace portal. -
Central authorization helpers.

Acceptance criteria: - Admin can register, verify and create a
workspace. - Agent can join only through a valid invitation. - Customer
can register for a resolved workspace. - Role cannot be escalated by
modifying request payloads. - Deactivated membership loses access. -
Cross-workspace authorization tests pass.

## 5. Phase 2 --- Ticket management

Tasks: - Ticket and ticket-counter models. - Atomic ticket number
allocation. - Create/list/detail/update operations. - Assignment and
reassignment. - Priority and status transition service. - Filters,
sorting, pagination and search. - Ticket activity records. - Customer
ownership checks.

Acceptance criteria: - Customer creates a ticket in the correct
workspace. - Admin sees workspace tickets. - Agent sees only tickets
allowed by policy. - Customer sees only their own tickets. - Concurrent
ticket creation does not duplicate ticket numbers. - Invalid status
changes are rejected. - Ticket history records key changes.

## 6. Phase 3 --- Conversations

Tasks: - Message model and APIs. - Public reply flow. - Internal note
flow. - Customer-safe message DTO. - Ticket activity timeline. - Bounded
polling using TanStack Query. - In-app notification creation for
assignment and new replies.

Acceptance criteria: - Customer and staff can exchange public replies. -
Staff can create internal notes. - Customer API responses never contain
internal notes. - Messages are ordered and paginated. - Polling pauses
when views are inactive and backs off on errors. - Duplicate sends are
prevented or safely handled.

## 7. Phase 4 --- Core dashboards and notifications

Tasks: - Admin summary aggregation. - Agent summary aggregation. -
Ticket counts by status. - Recent activity list. - Notification list and
unread count. - Mark notification read. - Empty/loading/error states.

Acceptance criteria: - Metrics are workspace-scoped and
role-appropriate. - Agent dashboard does not expose another workspace's
data. - Notification access is recipient-scoped. - Dashboard totals
reconcile with ticket queries for test fixtures.

## 8. Phase 5 --- Core quality and security hardening

Tasks: - Expand unit and integration coverage. - End-to-end critical
workflows. - Tenant-isolation test matrix. - Internal-note privacy
tests. - Rate-limit and validation tests. - Cookie/CORS/CSRF production
configuration verification. - Dependency audit and secret scan. - Error
and logging review.

Acceptance criteria: - Critical user journeys pass end-to-end. -
Cross-tenant and cross-customer access attempts fail. - Sensitive tokens
and credentials are absent from logs and client bundles. - No known
release-blocking vulnerabilities. - Production build and test suite
pass.

## 9. Phase 6 --- Initial deployment

Tasks: - Create production Atlas database. - Deploy API to Render. -
Deploy client to Vercel. - Configure environment variables, origins and
cookies. - Configure health checks and logs. - Seed non-sensitive demo
workspace, users and tickets. - Run production smoke tests. - Write
deployment and troubleshooting instructions.

Acceptance criteria: - Public frontend URL loads. - API health/readiness
checks work. - Admin, agent and customer demo journeys work in
production. - No development credentials or test secrets are used. -
Tenant isolation and internal-note privacy are verified against
production configuration. - README includes live URL, screenshots, setup
and demo instructions.

## 10. Post-launch phases

### Phase 7 --- Attachments and email

-   Object storage integration.
-   Signed upload/download workflow.
-   File validation and size limits.
-   Email provider integration.
-   Retry-safe notification delivery.

### Phase 8 --- SLA and background jobs

-   Define business hours, holidays and timezone behavior.
-   Configure first-response and resolution targets.
-   Add durable job queue and Redis if required.
-   Implement idempotent SLA warning/breach jobs.
-   Add SLA reporting.

### Phase 9 --- Advanced operations

-   Tags and saved views.
-   Configurable categories.
-   CSV exports.
-   Rich analytics.
-   Socket.IO event delivery with REST fallback.
-   Workspace branding.

## 11. Testing matrix

  Area               Required tests
  ------------------ --------------------------------------------------------
  Auth               Registration, login, logout, reset, expiry, revocation
  Membership         Invite, accept, revoke, deactivate, role checks
  Tenant isolation   Workspace A cannot access Workspace B
  Customer privacy   Customer A cannot access Customer B ticket
  Ticket             Create, list, update, assign, transition, pagination
  Messages           Public reply, internal note, visibility filtering
  Notifications      Recipient scope, unread/read behavior
  Polling            Cursor correctness, inactive pause, error backoff
  Deployment         Health, cookies, CORS, API-to-DB connectivity

## 12. Definition of done

A phase is complete only when: - Requirements for the phase are
implemented. - Relevant automated tests pass. - Typecheck, lint and
build pass where applicable. - Security and authorization implications
are reviewed. - Manual verification steps are recorded. - No unrelated
changes are included. - User reviews the outcome and approves the next
phase.

## 13. Risk register

  -----------------------------------------------------------------------
  Risk                                Mitigation
  ----------------------------------- -----------------------------------
  Tenant data leakage                 Mandatory workspace-scoped service
                                      queries and adversarial tests

  Role escalation                     Server-controlled role assignment
                                      and membership checks

  Internal note exposure              Separate customer DTO/query path
                                      and explicit tests

  Cross-site cookie issues            Decide domain topology early;
                                      verify CSRF/CORS in deployment

  Polling load                        Poll only active views, use cursors
                                      and backoff

  Duplicate ticket numbers            Atomic counter allocation

  Email delivery failure              Retry-safe jobs and visible
                                      delivery state

  File upload abuse                   Defer to post-launch; validate
                                      type, size and access

  Scope creep                         P0/P1/P2 release boundaries and
                                      phase approval

  Hosting constraints                 Verify provider limits and
                                      connection behavior before
                                      production
  -----------------------------------------------------------------------

## 14. Suggested delivery cadence

An indicative 6--10 week plan is reasonable for a focused build, but the
calendar depends on actual daily availability, debugging and review. Do
not optimize for a promised date at the expense of security or working
deployment.

## 15. Approval gates

1.  Approve all six specification documents.
2.  Resolve open technical and product decisions.
3.  Explicitly authorize Phase 0.
4.  Review Phase 0 results before Phase 1.
5.  Continue one phase at a time.
6.  Explicitly authorize any staging, commit or push.

## 16. Final release checklist

-   [ ] Live frontend and API.
-   [ ] Atlas production database configured.
-   [ ] Admin, agent and customer demo accounts.
-   [ ] Registration and invitation workflows.
-   [ ] Ticket creation and assignment.
-   [ ] Public conversation and internal notes.
-   [ ] Tenant and customer isolation tests.
-   [ ] Responsive UI and accessibility checks.
-   [ ] Error, loading and empty states.
-   [ ] README and architecture diagram.
-   [ ] Screenshots and short demo walkthrough.
-   [ ] Resume description matches verified functionality.

## 17. Approval

This plan is a draft. It does not authorize coding, deployment, or
repository changes. Wait for explicit approval of the specifications and
separate authorization to begin Phase 0.
