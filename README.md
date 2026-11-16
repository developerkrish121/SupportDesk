# SupportDesk

SupportDesk is a multi-tenant customer-support SaaS built as a TypeScript
monorepo. Workspace Admins, assigned Agents, and Customers have strictly scoped
workflows for tickets, conversations, service levels, knowledge articles,
private files, feedback, analytics, notifications, and real-time updates.

## Problem and features

Support teams need a shared system without exposing another tenant's data,
internal notes, or another Agent's queue. SupportDesk enforces those boundaries
in database queries, REST APIs, downloads, and socket subscriptions—not merely
by hiding UI.

- Ticket categories, assignment, priority, approved transitions, and activity.
- Public replies, staff-only notes, notifications, and atomic reopening.
- Private validated attachments through an authenticated API and Cloudinary.
- Versioned SLA policies, snapshots, idempotent evaluation, and reporting.
- Role-scoped dashboards, Knowledge Base publishing/search, and CSAT analytics.
- Authenticated Socket.IO with REST recovery and disconnected-only polling.

## Stack

React 19, Vite, Tailwind CSS, Recharts, TypeScript, Express 5, MongoDB/Mongoose,
Socket.IO, Argon2id, Zod, Cloudinary, Node test runner,
Vitest, Testing Library, Render, and Vercel.

## Architecture

```mermaid
flowchart LR
  Browser[React SPA] -->|REST + cookies + CSRF| API[Express API]
  Browser <-->|Authenticated Socket.IO| API
  API --> Mongo[(MongoDB Atlas)]
  API --> Cloudinary[(Authenticated Cloudinary assets)]
  API --> Email[Email provider]
  Cron[Render SLA Cron] --> Mongo
```

REST remains authoritative for persistence and recovery. Every protected query
and socket subscription derives identity from the validated session and applies
workspace membership plus role-specific scope. See
[Architecture](docs/ARCHITECTURE.md).

## Roles

| Capability                | Admin            | Agent             | Customer           |
| ------------------------- | ---------------- | ----------------- | ------------------ |
| Tickets                   | Entire workspace | Assigned only     | Own only           |
| Assignment/categories/SLA | Manage           | No                | No                 |
| Public replies            | Yes              | Yes               | Yes                |
| Internal notes            | Yes              | Yes               | Never visible      |
| Knowledge Base            | Full lifecycle   | Draft editing     | Published browsing |
| Analytics                 | Workspace        | Assigned workload | CSAT submission    |

## Security

- Opaque database sessions, expiration/revocation, and Argon2id passwords.
- Hashed verification, reset, invitation, and session tokens.
- Per-session CSRF, exact-origin credentialed CORS, secure production cookies,
  rate limits, Helmet headers, and bounded payloads.
- Server-side tenant, ticket, message, attachment, and socket authorization.
- Private storage keys and credentials never reach the browser.
- Integration cleanup refuses databases other than `supportdesk_test`.

## Local setup

Requires Node.js 20.19+ (Node 22 LTS recommended), npm 10+, and MongoDB access.

```powershell
npm install
npm run dev
```

Use an untracked `server/.env`; never commit secrets. Development defaults use
`http://localhost:5173` and `http://localhost:4000`.

### Environment reference

Backend: `NODE_ENV`, `PORT`, `MONGODB_URI`, `APP_ORIGIN`, `API_ORIGIN`,
`SESSION_SECRET`, `SESSION_TTL_HOURS`, `TRUST_PROXY_HOPS`, `COOKIE_SAME_SITE`,
optional `COOKIE_DOMAIN`, `EMAIL_PROVIDER_API_KEY`, `EMAIL_FROM`, optional
`EMAIL_API_URL`, `ATTACHMENT_STORAGE_PROVIDER`, `CLOUDINARY_CLOUD_NAME`,
`CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET`.

Frontend: public `VITE_API_ORIGIN` only. Never put secrets in `VITE_*` values.
Production startup validates required server configuration and the production
client build fails if its API origin is absent.

## Quality commands

```powershell
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
npm audit --omit=dev
```

Database tests load `server/.env.test`, force `/supportdesk_test`, and verify the
connected database before cleanup. The latest verified run contains 148 tests
(75 frontend and 73 backend), all passing.

## Deployment and screenshots

The API and Socket.IO share one Render web service, the SLA evaluator is a
separate Render Cron, and the client deploys to Vercel. Follow the
[deployment checklist](docs/DEPLOYMENT.md). Use fictional demo data and the
[screenshot/demo guide](docs/PORTFOLIO.md); no screenshots are fabricated.

Deployment status reported by the project owner:

- Render API: <https://supportdesk-9638.onrender.com>; `/api/v1/readiness`
  reports MongoDB connected.
- Vercel client: <https://supportdesk-jet.vercel.app>.

The final read-only smoke check independently confirmed HTTPS 200 responses from
the client, API health, and API readiness; readiness reported MongoDB connected.
It also confirmed exact-origin credentialed CORS, denied-origin behavior, and
unauthenticated Socket.IO namespace rejection. Authenticated production
workflows were not exercised against production data.

Production origin configuration:

- `API_ORIGIN=https://supportdesk-9638.onrender.com`
- `APP_ORIGIN=https://supportdesk-jet.vercel.app`
- `VITE_API_ORIGIN=https://supportdesk-9638.onrender.com`

## Known limitations

- End-to-end cross-origin authentication, Resend delivery, Cloudinary transfer,
  authenticated multi-user Socket.IO behavior, and Cron execution still require
  live smoke testing.
- The Render Cron blueprint is configured but run history is unverified. Render
  Cron Jobs currently have no free tier and impose a $1 monthly minimum per Cron
  service, so the scheduled evaluator is not a no-payment-card deployment.
- Socket.IO rooms are instance-local; horizontal scaling requires sticky
  routing and a shared adapter.
- Browser E2E automation is not configured. Database/API integration tests and
  focused component tests provide automated coverage. The bundled Windows
  computer-control runtime failed to initialize during final QA, and the
  headless Edge fallback was blocked by the correctly enforced development
  registration rate limit before authenticated role screenshots completed.
- Business calendars, AI, billing, and email-to-ticket are out of scope.

Approved specifications remain in `specifications/SupportDesk_Specifications_v1.0/`.

## Actual UI screenshots

- [Responsive Admin shell](qa-screenshots/admin/admin-1440.png)
- [Populated Admin ticket queue](qa-screenshots/module3-populated/admin-queue-1440.png)
- [Agent ticket detail](qa-screenshots/module4/agent-detail-1440.png)
- [Customer ticket detail on mobile](qa-screenshots/module4/customer-detail-390.png)
