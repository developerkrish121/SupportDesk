# SupportDesk --- Product Requirements Document

**Version:** 1.0\
**Status:** Draft for user review --- not approved for implementation\
**Product:** Multi-tenant customer support and ticket management SaaS

## 1. Executive summary

SupportDesk is a web-based customer support platform for small and
medium-sized businesses. It gives each business a workspace in which
administrators manage agents, customers submit support requests, agents
handle conversations, and the team tracks ticket status and service
performance.

The initial release prioritizes a secure, usable support workflow that
can be deployed and demonstrated. Advanced capabilities are deliberately
deferred until the core product is live and verified.

## 2. Problem and opportunity

Businesses often handle customer issues through fragmented email,
messaging and spreadsheets. This makes ownership unclear, makes it
difficult to track progress, and prevents managers from understanding
workload and response performance.

SupportDesk centralizes customer requests, assignment, communication and
operational visibility in one workspace.

## 3. Product goals

1.  Allow a business to create and operate an isolated support
    workspace.
2.  Allow authorized customers to create and track their own support
    tickets.
3.  Allow agents to work on tickets assigned to them or otherwise
    visible under workspace policy.
4.  Give workspace administrators control over membership and ticket
    operations.
5.  Provide reliable ticket conversations and an auditable ticket
    history.
6.  Deliver a production-hosted application suitable for a portfolio and
    internship interview demonstration.

## 4. Non-goals for initial release

-   AI-generated replies, AI classification or AI agents.
-   Native mobile applications.
-   Public knowledge-base authoring and article search.
-   Omnichannel integrations such as WhatsApp, Facebook or third-party
    email ingestion.
-   Billing, subscriptions, payment processing and usage metering.
-   Enterprise SSO, SAML and SCIM.
-   Advanced automation/rules builder.
-   Socket.IO real-time messaging; polling is used initially.
-   Complex custom reporting and data warehouse functionality.

These may be considered after the core release, based on demonstrated
need.

## 5. Target users and roles

### 5.1 Workspace Admin

A business owner or authorized administrator who creates a workspace,
configures it and manages its agents. Admin privileges are granted only
through a trusted workspace-creation or invitation flow, never by
accepting an arbitrary client-supplied role.

### 5.2 Support Agent

A staff member invited into a workspace by an administrator. Agents
handle tickets according to workspace permissions and assignment rules.

### 5.3 Customer

An end user who registers through a workspace-specific customer portal
and can create and view only their own tickets and conversations.

### 5.4 Platform operator

An operational role reserved for future internal platform
administration. It is not part of the public registration experience or
initial customer-facing feature set.

## 6. Product assumptions and constraints

-   The product is a multi-tenant SaaS application.
-   Each workspace has a stable ID and unique public slug.
-   Users authenticate with an account; workspace membership and role
    determine authorization.
-   A user may eventually belong to more than one workspace. The initial
    model should not prevent this, even if the first UI supports a
    single active workspace at a time.
-   MongoDB Atlas is the hosted database. Local development must not
    require Docker or a local database server.
-   The initial communication experience uses bounded polling, not
    persistent sockets.
-   Email delivery and file storage rely on external providers and must
    be configurable through environment variables.
-   All dates are stored as UTC instants and rendered in the user's
    local timezone.

## 7. Core user journeys

1.  Admin registers, verifies email, creates a workspace and enters the
    admin dashboard.
2.  Admin invites an agent; the agent accepts the invitation and joins
    with the Agent role.
3.  Customer opens a workspace-specific portal, registers or signs in,
    and creates a ticket.
4.  Agent views the queue, opens an authorized ticket, replies publicly
    or adds an internal note, and updates status.
5.  Customer views the ticket and replies; the ticket timeline reflects
    the conversation.
6.  Admin monitors ticket counts and basic workload/resolution metrics.

## 8. Functional requirements

Priority definitions: **P0** = required for initial deployed release;
**P1** = post-launch enhancement; **P2** = future consideration.

### 8.1 Identity and authentication

-   **AUTH-01 (P0):** Register and sign in using email and password.
-   **AUTH-02 (P0):** Provide distinct Admin, Agent and Customer entry
    points with role-safe server-side workflows.
-   **AUTH-03 (P0):** Verify email before privileged workspace
    operations.
-   **AUTH-04 (P0):** Use secure, HTTP-only, SameSite cookies for
    session credentials.
-   **AUTH-05 (P0):** Support logout and session invalidation.
-   **AUTH-06 (P0):** Support single-use, expiring password-reset
    tokens.
-   **AUTH-07 (P0):** Rate-limit authentication and password-reset
    endpoints.
-   **AUTH-08 (P0):** Never accept a role or workspace membership from
    an untrusted request body as proof of authorization.

### 8.2 Workspace and membership

-   **ORG-01 (P0):** Admin can create a workspace with a unique slug.
-   **ORG-02 (P0):** Workspace data is isolated by server-enforced
    tenant scope.
-   **ORG-03 (P0):** Admin can invite agents by email.
-   **ORG-04 (P0):** Invitation tokens are random, hashed at rest,
    expiring and single-use.
-   **ORG-05 (P0):** Admin can list and deactivate workspace agents.
-   **ORG-06 (P0):** Deactivated members cannot access workspace
    resources.
-   **ORG-07 (P1):** Support multiple workspace memberships per user
    with workspace switching.
-   **ORG-08 (P1):** Workspace branding and configurable operating
    hours.

### 8.3 Customer portal

-   **CUS-01 (P0):** Customer can register and sign in through a
    workspace-specific portal.
-   **CUS-02 (P0):** Customer can create a ticket with subject,
    description and category.
-   **CUS-03 (P0):** Customer can list and view only their own tickets
    in that workspace.
-   **CUS-04 (P0):** Customer can add public replies to their tickets.
-   **CUS-05 (P0):** Customer can see status and public conversation
    history.
-   **CUS-06 (P1):** Customer can attach files subject to upload
    restrictions.
-   **CUS-07 (P1):** Customer can request reopening of an eligible
    resolved ticket.

### 8.4 Ticket management

-   **TKT-01 (P0):** Create a ticket with a unique, human-readable
    workspace-scoped ticket number.
-   **TKT-02 (P0):** Track subject, description, category, priority,
    status, requester, assignee and timestamps.
-   **TKT-03 (P0):** Admin can view all workspace tickets.
-   **TKT-04 (P0):** Agent can view tickets according to workspace
    access policy and assignment.
-   **TKT-05 (P0):** Admin and authorized agents can assign or reassign
    tickets.
-   **TKT-06 (P0):** Authorized staff can change priority and status.
-   **TKT-07 (P0):** Support filtering, sorting, pagination and text
    search.
-   **TKT-08 (P0):** Record important ticket changes in an activity
    history.
-   **TKT-09 (P0):** Enforce valid status transitions on the server.
-   **TKT-10 (P1):** Add tags, saved views and bulk actions.
-   **TKT-11 (P1):** Add configurable ticket categories and priority
    policies.

### 8.5 Conversations

-   **MSG-01 (P0):** Ticket has an ordered conversation thread.
-   **MSG-02 (P0):** Customer and staff can post public replies where
    authorized.
-   **MSG-03 (P0):** Staff can create private internal notes.
-   **MSG-04 (P0):** Customer APIs must never return internal notes.
-   **MSG-05 (P0):** Poll for new messages and ticket updates at a
    bounded interval while a ticket is open.
-   **MSG-06 (P0):** Persist message author, visibility, timestamp and
    ticket/workspace references.
-   **MSG-07 (P1):** Add attachments and Socket.IO delivery after the
    initial deployment.

### 8.6 Dashboard and reporting

-   **DASH-01 (P0):** Admin dashboard shows total, open, pending and
    resolved ticket counts.
-   **DASH-02 (P0):** Agent dashboard shows assigned and actionable
    tickets.
-   **DASH-03 (P0):** Show recent ticket activity.
-   **DASH-04 (P1):** Add response-time, resolution-time and
    agent-performance analytics.
-   **DASH-05 (P1):** Export filtered reports to CSV.

### 8.7 Notifications

-   **NOT-01 (P0):** Show in-app notifications for ticket assignment and
    new public replies.
-   **NOT-02 (P0):** Track read/unread state.
-   **NOT-03 (P1):** Send transactional email notifications.
-   **NOT-04 (P1):** Add user notification preferences and SLA alerts.

## 9. Ticket lifecycle

Initial statuses: - **Open:** Newly created and awaiting staff action. -
**In Progress:** A staff member is actively handling it. - **Pending:**
Waiting for customer or an external dependency. - **Resolved:** Staff
considers the issue solved; customer may be allowed to reply/reopen
under a defined policy. - **Closed:** Terminal state for the initial
workflow; reopening requires an explicit policy or a new ticket.

Transitions must be validated server-side. A customer may create a
ticket and add replies, but cannot assign it, change its priority, or
directly mark it resolved/closed.

## 10. Business rules

-   Every tenant-owned record has a `workspaceId`.
-   Every tenant-scoped read and write is constrained by the
    authenticated user's active workspace membership.
-   Customer access additionally requires `requesterId` to match the
    authenticated customer.
-   An internal note is staff-only and is excluded from all
    customer-facing response DTOs.
-   Only an active Admin can invite, deactivate or change staff
    membership.
-   Agents cannot grant themselves Admin privileges.
-   Ticket numbers are unique within a workspace, not necessarily
    globally.
-   Ticket activity and conversation timestamps are server-generated.
-   Ticket ownership and status changes are recorded.
-   Deactivated users lose access immediately, including existing
    sessions after membership checks.

## 11. UX requirements

-   Professional, restrained light theme.
-   Consistent sidebar and top navigation for staff interfaces.
-   Clear ticket status and priority indicators; do not rely on color
    alone.
-   Responsive layouts for desktop, tablet and mobile.
-   Loading, empty, error, success and permission-denied states for
    every major workflow.
-   Accessible labels, keyboard focus, semantic controls and readable
    contrast.
-   Avoid exposing staff-only controls in customer views.

## 12. Success metrics for the portfolio release

-   A new admin can create a workspace and reach its dashboard.
-   An agent can accept an invitation and handle a ticket.
-   A customer can create a ticket and exchange public replies.
-   Internal notes remain invisible to customers.
-   Cross-workspace and cross-customer access tests pass.
-   Core workflows pass automated integration tests.
-   The deployed frontend and backend work against the hosted database
    without local Docker.
-   A recruiter can use seeded demo accounts to explore the product
    safely.

## 13. Release plan

### Initial deployed release (P0)

Authentication, workspace creation, agent invitations, customer portal,
ticket management, public replies, internal notes, bounded polling,
basic dashboards, in-app notifications, core tests and deployment.

### Post-launch release (P1)

Attachments, email notifications, SLA policies and background
processing, richer analytics, CSV export, tags/saved views, Socket.IO
and workspace branding.

### Future (P2)

Billing, integrations, knowledge base, advanced automation, AI
assistance, SSO and native mobile clients.

## 14. Acceptance and approval

This PRD is a draft specification. It becomes authoritative only after
explicit user approval. No implementation is authorized by the creation
of this document.
