# SupportDesk --- Technical Requirements Document

**Version:** 1.0\
**Status:** Draft for user review --- not approved for implementation

## 1. Technical objectives

Build a maintainable, secure, deployable multi-tenant web application
using the MERN ecosystem and TypeScript. Development must work without
Docker or a local PostgreSQL service.

## 2. Selected stack

### Frontend

-   React 19, TypeScript and Vite.
-   React Router for route composition and protected layouts.
-   Tailwind CSS for styling.
-   TanStack Query for server state, caching, invalidation and polling.
-   React Hook Form and Zod for forms and client-side schema feedback.
-   Recharts for post-launch reporting visualizations.

### Backend

-   Node.js LTS, Express and TypeScript.
-   Mongoose for MongoDB access and schema/index definitions.
-   Zod for request validation.
-   Secure cookie-based authentication.
-   Polling over REST for initial updates.
-   Socket.IO only in a later phase.

### Hosted services

-   MongoDB Atlas: primary database.
-   Vercel: frontend hosting.
-   Render: API hosting.
-   Resend or equivalent: transactional email, introduced when email
    workflows are implemented.
-   Cloudinary or equivalent: attachment storage, introduced with
    attachment support.

Provider choice for email and file storage remains replaceable behind
small service interfaces.

## 3. Architecture overview

The application is a TypeScript monorepo with independently runnable
client and server applications.

``` text
Browser
  |
  | HTTPS, secure session cookie
  v
React SPA (Vercel)
  |
  | REST /api/v1
  v
Express API (Render)
  |-- Authentication and session middleware
  |-- Workspace membership and authorization
  |-- Feature modules
  |-- Validation and error handling
  |
  v
MongoDB Atlas
```

External email and object-storage providers are called from server-side
services only. Secrets are never exposed to the browser.

## 4. Repository and code organization

``` text
supportdesk/
  client/
    src/
      app/
      components/
      features/
      layouts/
      pages/
      routes/
      lib/
      hooks/
  server/
    src/
      config/
      modules/
      middleware/
      services/
      jobs/
      utils/
      app.ts
      server.ts
  docs/
  package.json
  tsconfig.base.json
```

Feature modules should own their routes, controllers, validation schemas
and service logic. Shared utilities should be introduced only when more
than one feature needs them. Avoid a large generic abstraction layer.

## 5. API conventions

-   Prefix: `/api/v1`.
-   JSON request and response bodies.
-   Consistent error envelope with stable machine-readable error code
    and safe message.
-   Validate params, query and body at the API boundary.
-   Use appropriate HTTP status codes.
-   Paginate list endpoints; never return unbounded ticket or message
    collections.
-   Use ISO 8601 UTC timestamps.
-   Use a stable DTO layer; do not serialize Mongoose documents directly
    as public API contracts.
-   Never expose password hashes, reset tokens, invitation token hashes,
    internal notes to customers, or private operational metadata.

Suggested error shape:

``` json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "You do not have permission to perform this action."
  }
}
```

## 6. Authentication and session design

Use an opaque random session token in an HTTP-only cookie, with only a
hash of the token stored server-side. This avoids placing long-lived
bearer credentials in localStorage and makes server-side revocation
straightforward.

Cookie settings: - `HttpOnly: true` - `Secure: true` in production -
`SameSite: Lax` where deployment topology permits - narrow `Path` and
appropriate domain configuration - explicit expiry

Because frontend and API may be on different origins, deployment must
verify cookie and CORS behavior. Prefer same-site custom domains where
practical. If cross-site cookies are required, use
`SameSite=None; Secure` and add robust CSRF protection.

Additional controls: - Passwords hashed with Argon2id or bcrypt using a
reviewed work factor. - Rate limiting on login, registration,
verification and reset endpoints. - Password reset tokens are random,
hashed at rest, short-lived and single-use. - Email verification tokens
are single-use and expire. - Session invalidation on logout, password
reset and account deactivation. - CSRF protection for state-changing
cookie-authenticated requests. - Do not log passwords, cookies, tokens
or message contents unnecessarily.

## 7. Authorization and multi-tenancy

Authorization is enforced by the server on every request.

A tenant-scoped request must: 1. Authenticate the session. 2. Resolve
the requested workspace from a trusted route identifier or selected
workspace context. 3. Load and verify an active membership for the
authenticated user. 4. Check the membership role and resource-specific
permissions. 5. Apply `workspaceId` to every tenant-owned database
query. 6. For customer resources, additionally constrain by
`requesterId`.

Never trust `workspaceId`, `role`, `assigneeId` or `requesterId`
supplied by the client without authorization and ownership checks.

Prefer explicit service functions that require a workspace context over
relying on developers to remember tenant filters. Do not add global
Mongoose middleware as the sole tenant-security boundary; it can be
bypassed by aggregation, raw collection access or overlooked query
paths.

## 8. Database and consistency

-   MongoDB Atlas is the only required database for local and production
    environments.
-   Local development uses a dedicated Atlas development database or a
    local MongoDB installation if the developer independently has one;
    Docker is not required.
-   Production and test databases must be separate from development.
-   Use Mongoose schemas with explicit validation and indexes.
-   Add indexes based on actual query patterns.
-   Use atomic updates for ticket sequence allocation and state changes.
-   Use MongoDB transactions only where multi-document consistency is
    required and the Atlas deployment supports them.
-   Avoid embedding unbounded message histories inside ticket documents;
    store messages separately.

## 9. Polling and update strategy

Initial release uses REST polling: - Poll only while the relevant inbox
or ticket view is active. - Use a modest interval (initial proposal:
10--20 seconds), with backoff on errors and when the tab is inactive. -
Stop polling on unmount or when the user leaves the relevant view. - Use
`updatedAt` or a cursor to fetch changes since the last successful
request. - Invalidate/refetch relevant TanStack Query keys after user
actions. - Do not poll every endpoint globally.

Later Socket.IO rollout: - Authenticate socket connections using the
same session identity. - Authorize workspace and ticket room joins
server-side. - Never accept arbitrary room names from clients. - Emit
minimal event payloads; clients refetch authorized resources. - Retain
REST as the source of truth and fallback.

## 10. File storage

Attachments are post-launch. Store file bytes in object storage, not
MongoDB documents. MongoDB stores metadata such as object key, original
filename, MIME type, size, uploader, workspace and ticket references.

Controls: - Allowlist file types and enforce size limits. - Validate
actual content where feasible; do not trust browser MIME alone. -
Generate opaque object keys. - Use short-lived signed upload/download
URLs where appropriate. - Check ticket and workspace access before
issuing URLs. - Prevent executable content from being served inline. -
Apply malware scanning if the product's risk and deployment budget
justify it.

## 11. Background jobs and SLA processing

SLA processing is post-launch. A durable queue such as BullMQ with Redis
may be introduced when scheduled deadline processing is required. Do not
rely on an in-process timer in a horizontally scaled production API.

Jobs must be idempotent, retry safely and record failure state. SLA
calculations must account for configured business hours and timezone
only after those rules are explicitly specified.

## 12. Security baseline

-   HTTPS in production.
-   Helmet and restrictive CORS allowlist.
-   Rate limiting and request size limits.
-   Zod validation and output DTO allowlists.
-   Safe MongoDB query construction; reject operator injection.
-   Parameterized/structured database operations through Mongoose.
-   Authorization checks on every resource operation.
-   Tenant-isolation tests for all major collections.
-   Audit important administrative actions.
-   Dependency and secret scanning before release.
-   No secrets in Git, client bundles, logs or screenshots.

## 13. Testing strategy

-   Unit tests for domain rules, validation and permission helpers.
-   API integration tests against an isolated test database.
-   Tests for authentication, role permissions, tenant isolation and
    customer ownership.
-   Tests proving internal notes are excluded from customer DTOs.
-   Frontend component tests for critical states.
-   End-to-end tests for admin onboarding, agent invitation, ticket
    creation and conversation.
-   Production smoke tests after deployment.

Test data must be deterministic and must not use production credentials
or data.

## 14. Observability and operations

-   Structured server logs with request correlation IDs.
-   Redact credentials and sensitive personal data.
-   Health endpoint reports process health; database readiness should be
    distinguishable.
-   Monitor API errors, latency and database connection failures.
-   Graceful shutdown closes server and database connections.
-   Configure backups and verify a restore procedure before treating
    production data as durable.

## 15. Environment configuration

Example variable names (values must be supplied privately):

``` env
NODE_ENV=
PORT=
MONGODB_URI=
SESSION_SECRET=
APP_ORIGIN=
API_ORIGIN=
COOKIE_DOMAIN=
EMAIL_PROVIDER_API_KEY=
EMAIL_FROM=
```

Do not commit `.env` files. Commit `.env.example` with placeholders.
Validate required environment variables at startup and fail clearly when
missing.

## 16. Deployment design

-   Client deployed to Vercel.
-   API deployed to Render.
-   MongoDB Atlas network access restricted to the smallest practical
    set; avoid unrestricted access where possible.
-   Configure production CORS, cookie, CSRF and origin settings
    explicitly.
-   Use separate development, test and production databases.
-   Run smoke tests after each production deployment.
-   Keep migrations/index creation and seed operations explicit and
    repeatable.

## 17. Technical decisions requiring confirmation

-   Session duration and idle timeout.
-   Exact password hashing algorithm and work factor.
-   Whether a user can belong to multiple workspaces in v1 UI.
-   Exact polling interval and pagination strategy.
-   Email provider and sender-domain setup.
-   Production custom-domain strategy for same-site cookies.
-   Backup retention and restore objectives.

## 18. Approval

This TRD is a draft. It does not authorize implementation. Resolve open
decisions and obtain explicit approval before Phase 0.
