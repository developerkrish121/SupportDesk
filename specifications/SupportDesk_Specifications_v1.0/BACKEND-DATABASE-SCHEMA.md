# SupportDesk --- Backend and Database Schema

**Version:** 1.0\
**Status:** Draft for user review --- not approved for implementation

## 1. Data design principles

-   MongoDB Atlas with Mongoose.
-   Every tenant-owned record includes `workspaceId`.
-   User identity is separate from workspace membership.
-   Messages are separate documents; do not embed unbounded conversation
    arrays in tickets.
-   Store timestamps in UTC.
-   Use explicit DTOs and validation at API boundaries.
-   Use ObjectId references where relationships are needed.
-   Add indexes for actual list, lookup and authorization query
    patterns.
-   Avoid duplicating sensitive user data unnecessarily.

## 2. Core collections

### 2.1 users

Purpose: global identity and authentication profile.

Fields: - `_id: ObjectId` - `name: string` - `email: string` (normalized
lowercase) - `passwordHash: string` - `emailVerifiedAt: Date | null` -
`status: active | disabled` - `createdAt`, `updatedAt`

Indexes: - Unique index on normalized `email`.

Do not store a global role on the user. Roles belong to workspace
memberships.

### 2.2 workspaces

Purpose: tenant/business boundary.

Fields: - `_id: ObjectId` - `name: string` - `slug: string` -
`status: active | suspended` - `createdBy: ObjectId` -
`settings: { timezone?: string, ... }` - `createdAt`, `updatedAt`

Indexes: - Unique index on normalized `slug`.

### 2.3 memberships

Purpose: connect users to workspaces and define tenant-specific roles.

Fields: - `_id: ObjectId` - `workspaceId: ObjectId` -
`userId: ObjectId` - `role: admin | agent | customer` -
`status: active | deactivated` - `joinedAt: Date` - `createdAt`,
`updatedAt`

Indexes: - Unique compound index `{ workspaceId: 1, userId: 1 }`. -
Query index `{ userId: 1, status: 1 }`.

A user may have different roles in different workspaces, subject to the
product's role policy. The first UI may limit active workspace selection
to one at a time.

### 2.4 invitations

Purpose: secure agent invitation workflow.

Fields: - `_id: ObjectId` - `workspaceId: ObjectId` - `email: string` -
`role: agent` (only Agent for initial invitation flow) -
`tokenHash: string` - `invitedBy: ObjectId` - `expiresAt: Date` -
`acceptedAt: Date | null` - `revokedAt: Date | null` - `createdAt`,
`updatedAt`

Indexes: - Unique index on `tokenHash`. - TTL index on `expiresAt` may
clean expired documents, but application logic must still check expiry
because TTL deletion is asynchronous. - Query index
`{ workspaceId: 1, email: 1, acceptedAt: 1 }`.

### 2.5 tickets

Purpose: customer support case.

Fields: - `_id: ObjectId` - `workspaceId: ObjectId` -
`ticketNumber: number` - `subject: string` - `description: string` -
`category: string` or category reference (decision below) -
`priority: low | medium | high | urgent` -
`status: open | in_progress | pending | resolved | closed` -
`requesterId: ObjectId` (customer membership/user identity policy must
be consistent) - `assigneeId: ObjectId | null` (membership ID
recommended) - `createdAt`, `updatedAt` - `resolvedAt: Date | null` -
`closedAt: Date | null` - `lastMessageAt: Date | null`

Indexes: - Unique compound `{ workspaceId: 1, ticketNumber: 1 }`. -
`{ workspaceId: 1, status: 1, updatedAt: -1 }`. -
`{ workspaceId: 1, assigneeId: 1, status: 1, updatedAt: -1 }`. -
`{ workspaceId: 1, requesterId: 1, updatedAt: -1 }`. - Add text/search
indexes only after selecting and testing the search approach.

Use an atomic workspace-scoped counter or another concurrency-safe
ticket-number allocation strategy. Do not calculate the next number
using `countDocuments()`.

### 2.6 messages

Purpose: ticket conversation entries.

Fields: - `_id: ObjectId` - `workspaceId: ObjectId` -
`ticketId: ObjectId` - `authorId: ObjectId` -
`authorMembershipId: ObjectId` - `visibility: public | internal` -
`body: string` - `createdAt`, `updatedAt` - `editedAt: Date | null`
(optional policy)

Indexes: - `{ workspaceId: 1, ticketId: 1, createdAt: 1, _id: 1 }`. -
`{ workspaceId: 1, authorId: 1, createdAt: -1 }`.

Customer message queries must explicitly include `visibility: public`.
Do not depend only on frontend filtering.

### 2.7 ticketActivities

Purpose: auditable timeline of important ticket changes.

Fields: - `_id: ObjectId` - `workspaceId: ObjectId` -
`ticketId: ObjectId` - `actorId: ObjectId` -
`type: created | assigned | priority_changed | status_changed | category_changed | reopened | closed` -
`fromValue: mixed | null` - `toValue: mixed | null` - `createdAt: Date`

Indexes: - `{ workspaceId: 1, ticketId: 1, createdAt: 1 }`.

Do not store secrets or unnecessary message content in activity records.

### 2.8 notifications

Purpose: in-app notifications.

Fields: - `_id: ObjectId` - `workspaceId: ObjectId` -
`recipientId: ObjectId` -
`type: ticket_assigned | new_public_reply | status_changed` -
`ticketId: ObjectId` - `actorId: ObjectId | null` -
`readAt: Date | null` - `createdAt: Date`

Indexes: - `{ recipientId: 1, readAt: 1, createdAt: -1 }`. -
`{ workspaceId: 1, recipientId: 1, createdAt: -1 }`.

### 2.9 sessions

Purpose: revocable authenticated sessions.

Fields: - `_id: ObjectId` - `userId: ObjectId` - `tokenHash: string` -
`expiresAt: Date` - `revokedAt: Date | null` - `createdAt: Date` -
`lastSeenAt: Date | null` - optional safe device metadata

Indexes: - Unique `tokenHash`. - TTL index on `expiresAt`; application
must still validate expiry and revocation.

### 2.10 emailTokens

Purpose: verification and password reset token records.

Fields: - `_id: ObjectId` - `userId: ObjectId` -
`purpose: email_verification | password_reset` - `tokenHash: string` -
`expiresAt: Date` - `consumedAt: Date | null` - `createdAt: Date`

Indexes: - Unique `tokenHash`. - TTL index on `expiresAt`.

### 2.11 ticketCounters

Purpose: concurrency-safe ticket number sequence per workspace.

Fields: - `_id: ObjectId` (workspace ID or a stable counter key) -
`workspaceId: ObjectId` - `nextValue: number`

Indexes: - Unique `workspaceId`.

## 3. Identity reference decision

Use `userId` for authentication identity and `membershipId` where a
relationship must be tied to a specific workspace role. For tickets: -
`requesterId` should reference the customer membership document. -
`assigneeId` should reference the agent membership document. -
`messages.authorId` references the user; `authorMembershipId` records
the workspace membership used for the action.

This avoids ambiguity if a user belongs to multiple workspaces. API DTOs
may expose safe user profile fields separately.

## 4. Tenant isolation invariants

-   Every ticket, message, activity, notification and invitation query
    includes the relevant `workspaceId`.
-   Ticket lookup uses both workspace and ticket identity.
-   Message lookup first verifies ticket access, then scopes messages by
    workspace and ticket.
-   Customer ticket access additionally filters by their customer
    membership ID.
-   Agent membership must be active before accessing workspace data.
-   A workspace slug is a locator, not proof of authorization.
-   Never accept membership IDs as sufficient proof; resolve them under
    the authenticated user and workspace.

## 5. API module boundaries

Suggested modules: - `auth`: register, login, logout, session, email
verification, password reset. - `workspaces`: create, resolve by slug,
profile. - `members`: invitations, accept invitation, list,
deactivate. - `tickets`: create, list, detail, update, assign, status
transition. - `messages`: list and create public replies/internal
notes. - `activities`: ticket history read model. - `notifications`:
list, unread count, mark read. - `dashboard`: role-scoped summary
aggregates.

## 6. Initial API surface

All routes are under `/api/v1`.

### Authentication

-   `POST /auth/admin/register`
-   `POST /auth/customer/register`
-   `POST /auth/login`
-   `POST /auth/logout`
-   `GET /auth/session`
-   `POST /auth/email/verify`
-   `POST /auth/password/forgot`
-   `POST /auth/password/reset`

Agent registration is invitation-driven, not a public role-selecting
endpoint.

### Workspaces and members

-   `POST /workspaces`
-   `GET /workspaces/by-slug/:slug`
-   `GET /workspaces/:workspaceId/members`
-   `POST /workspaces/:workspaceId/invitations`
-   `POST /invitations/accept`
-   `DELETE /workspaces/:workspaceId/members/:membershipId`

### Tickets

-   `POST /workspaces/:workspaceId/tickets`
-   `GET /workspaces/:workspaceId/tickets`
-   `GET /workspaces/:workspaceId/tickets/:ticketId`
-   `PATCH /workspaces/:workspaceId/tickets/:ticketId`
-   `POST /workspaces/:workspaceId/tickets/:ticketId/assign`
-   `POST /workspaces/:workspaceId/tickets/:ticketId/transitions`

### Messages

-   `GET /workspaces/:workspaceId/tickets/:ticketId/messages`
-   `POST /workspaces/:workspaceId/tickets/:ticketId/messages`

### Notifications and dashboard

-   `GET /workspaces/:workspaceId/notifications`
-   `PATCH /workspaces/:workspaceId/notifications/:notificationId/read`
-   `GET /workspaces/:workspaceId/dashboard/summary`

Every route requires explicit authentication and authorization
appropriate to its operation.

## 7. Validation and domain rules

-   Normalize emails and slugs.
-   Limit subject, description and message lengths.
-   Reject unsupported enum values.
-   Validate referenced users/memberships belong to the same workspace.
-   Reject assignment to deactivated or non-agent membership.
-   Reject customer attempts to set staff-only fields.
-   Validate transition graph on the server.
-   Use atomic updates for ticket assignment/status where concurrent
    updates matter.
-   Use a transaction or carefully designed compensating behavior when
    ticket creation must create ticket, initial message and activity
    together.

## 8. Data retention and deletion

-   Account deactivation should revoke sessions.
-   Workspace suspension blocks access without deleting tenant data.
-   Deletion and retention policy requires a product/legal decision
    before production use.
-   Do not cascade-delete tickets or audit records merely because a user
    is deactivated.
-   Define export and deletion workflows before accepting real customer
    data at scale.

## 9. Schema decisions still open

1.  Whether categories are free-text in initial release or a
    `ticketCategories` collection. Recommendation: fixed validated
    category enum initially, configurable collection post-launch.
2.  Whether ticket requester and assignee references are membership IDs.
    Recommendation: yes.
3.  Whether customer membership is created automatically on first portal
    registration. Recommendation: yes, after verified identity.
4.  Whether users can have multiple active workspace memberships in
    initial UI. Data model supports it; UI may defer switching.
5.  Whether message editing/deletion is allowed. Recommendation: no
    editing/deletion in initial release; preserve audit clarity.
6.  Ticket number format and whether it includes a prefix.

## 10. Approval

This schema and API design is a draft. No database or API implementation
should begin until the user approves it.
