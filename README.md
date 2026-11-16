# SupportDesk

**A secure, multi-tenant customer-support platform for teams that need clear ownership, private collaboration, measurable service levels, and real-time customer communication.**

[![CI](https://github.com/developerkrish121/SupportDesk/actions/workflows/ci.yml/badge.svg)](https://github.com/developerkrish121/SupportDesk/actions/workflows/ci.yml)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![Express 5](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose-47A248?logo=mongodb&logoColor=white)

[Live application](https://supportdesk-jet.vercel.app) · [API health](https://supportdesk-9638.onrender.com/api/v1/health) · [Deployment guide](docs/DEPLOYMENT.md) · [Architecture](docs/ARCHITECTURE.md)

## Table of contents

- [Overview](#overview)
- [Key features](#key-features)
- [Roles and workflow](#roles-and-workflow)
- [Technology stack](#technology-stack)
- [Architecture](#architecture)
- [Project structure](#project-structure)
- [Local setup](#local-setup)
- [Running the application](#running-the-application)
- [Testing and quality](#testing-and-quality)
- [Security model](#security-model)
- [Screenshots](#screenshots)
- [Deployment](#deployment)
- [Project status and limitations](#project-status-and-limitations)
- [Future improvements](#future-improvements)
- [Contributing and license](#contributing-and-license)
- [Contact](#contact)

## Overview

SupportDesk brings ticket intake, staff collaboration, self-service content, service-level tracking, customer feedback, and operational reporting into one workspace-scoped application. It serves three distinct audiences—Admins, assigned Agents, and Customers—without relying on client-side hiding for access control.

The project is a TypeScript npm-workspace monorepo with a React single-page application and an Express API. MongoDB is the persistence layer, Socket.IO supplies authorized real-time updates, Cloudinary stores private attachments, and a provider-backed mail adapter handles verification, password-reset, and invitation messages. Development can use safe email previews without pretending that a provider delivered a message.

The central design goal is strict tenant and role isolation. Protected REST queries, attachment transfers, and socket subscriptions all derive their scope from a validated server-side session and active workspace membership.

## Key features

### Authentication and workspace access

- Admin and Customer registration with email verification.
- Secure login, logout, forgot-password, reset-password, and session revocation flows.
- Agent invitations with expiry, single-use acceptance, resend support, and email matching.
- Multi-workspace resolution and active-membership enforcement.
- Development-only email preview links that remain unavailable in production.

### Ticket management

- Workspace-scoped ticket creation, categories, priorities, assignment, search, filtering, sorting, and pagination.
- Server-enforced states: `Open`, `In Progress`, `Pending`, `Resolved`, and terminal `Closed`.
- Admin access to the workspace queue, Agent access to assigned tickets only, and Customer access to owned tickets only.
- Approved reopening and closing behavior enforced by the API rather than inferred by the UI.
- Full ticket activity and customer/assignee context.

### Conversation and private attachments

- Public replies for authorized participants and staff-only internal notes.
- Internal-note privacy across APIs, real-time events, and attachment downloads.
- Authenticated server-side upload and download for PDF, PNG, JPG/JPEG, and TXT files.
- Content validation, a 5 MB per-file limit, and at most five attachments per message.
- Private Cloudinary authenticated assets, short-lived signed retrieval, and orphan cleanup after failed persistence.

### Team and workspace administration

- Agent invitations, member role changes, activation/deactivation, and last-admin protection.
- Workspace-specific ticket categories with normalized, unique names and active/inactive states.
- Historical tickets remain valid when a category is later deactivated.
- Workspace settings and role-aware navigation.

### SLA management

- Workspace SLA policies by priority with immutable policy snapshots on tickets.
- First-response and resolution targets, pending-state pause behavior, warning events, and breach events.
- Idempotent evaluation suitable for a scheduled worker.
- SLA status integrated into ticket detail, dashboards, and reporting.

### Knowledge Base

- Workspace-scoped article categories, draft authoring, editing, publishing, unpublishing, and search.
- Admin lifecycle control, Agent draft workflows, and published-only Customer access.
- Public self-service browsing stays separate from staff management controls.

### Customer satisfaction and analytics

- One CSAT response per eligible resolved ticket, with rating and optional comments.
- Admin reporting for volume, status, priority, SLA, workload, trends, and satisfaction.
- Date-range filtering and responsive Recharts visualizations.

### Notifications and real-time updates

- Authenticated Socket.IO connections and authorization-aware workspace, user, and ticket rooms.
- Live ticket, message, notification, assignment, and session-revocation updates.
- REST remains authoritative for persistence and reconnection recovery.
- Polling recovery is limited to disconnected periods rather than duplicating an active socket stream.

## Roles and workflow

| Capability         | Admin                                | Agent                                       | Customer                      |
| ------------------ | ------------------------------------ | ------------------------------------------- | ----------------------------- |
| Ticket visibility  | Every ticket in the active workspace | Tickets assigned to their active membership | Tickets they created          |
| Create tickets     | Yes                                  | According to staff workflow                 | Yes                           |
| Assign tickets     | Yes                                  | No privilege escalation                     | No                            |
| Public replies     | Yes                                  | On assigned tickets                         | On owned tickets              |
| Internal notes     | Yes                                  | On assigned tickets                         | Never visible                 |
| Categories and SLA | Manage                               | View applicable values                      | Select active categories only |
| Team management    | Invite and manage members            | No                                          | No                            |
| Knowledge Base     | Full lifecycle                       | Draft authoring/editing                     | Published articles only       |
| Reporting          | Workspace analytics and CSAT         | Assigned-work context                       | Submit eligible CSAT          |

A typical workflow is:

1. An Admin creates a workspace, configures categories and SLA policies, and invites Agents.
2. A verified Customer creates a categorized ticket in that workspace.
3. An Admin assigns the ticket to an active Agent.
4. The Agent and Customer exchange public replies while staff can add private internal notes.
5. SLA events, notifications, and authorized real-time updates keep the workspace current.
6. The ticket is resolved, the Customer may submit CSAT once, and an Admin may close it under the approved transition rules.

## Technology stack

| Layer          | Technologies                                                                                   |
| -------------- | ---------------------------------------------------------------------------------------------- |
| Frontend       | React 19, React Router, TypeScript, Vite 7, Tailwind CSS 4, Recharts                           |
| Backend        | Node.js, Express 5, TypeScript, Zod                                                            |
| Data           | MongoDB, Mongoose 9, transactions and indexes                                                  |
| Authentication | Argon2id, opaque database-backed sessions, CSRF tokens, secure cookies                         |
| Real-time      | Socket.IO server and client                                                                    |
| Files          | Multer validation and private Cloudinary authenticated assets                                  |
| Email          | Provider adapter compatible with Resend's email API; safe development preview mode             |
| Testing        | Node test runner, `tsx`, Vitest, Testing Library, Supertest, database-backed integration tests |
| Operations     | Render web service and Cron Job, Vercel, MongoDB Atlas, GitHub Actions                         |

## Architecture

```mermaid
flowchart LR
  User[Admin / Agent / Customer] --> SPA[React SPA on Vercel]
  SPA -->|REST, session cookie, CSRF| API[Express API on Render]
  SPA <-->|Authenticated Socket.IO| API
  API --> Guard[Validation, session, membership, role and resource guards]
  Guard --> Services[Domain services]
  Services --> DB[(MongoDB Atlas)]
  Services --> Files[(Private Cloudinary assets)]
  Services --> Mail[Email provider]
  Cron[Render SLA Cron] --> SLA[SLA evaluator]
  SLA --> DB
  API --> Realtime[Authorized event publisher]
  Realtime --> SPA
```

The API is the trust boundary. Browser state and route parameters never determine authorization by themselves. REST persists the source of truth; Socket.IO distributes authorized changes and triggers recovery queries after reconnects. The SLA worker uses the same server domain logic and database configuration as the API.

For deeper implementation notes, see [Architecture](docs/ARCHITECTURE.md), [real-time design](docs/REALTIME.md), [Knowledge Base](docs/KNOWLEDGE_BASE.md), and [CSAT](docs/CSAT.md).

## Project structure

```text
SupportDesk/
├── .github/workflows/ci.yml       # Linux CI with MongoDB replica set
├── client/
│   ├── src/                       # React routes, components, API and socket clients
│   ├── .env.example               # Public client configuration template
│   └── package.json
├── server/
│   ├── src/
│   │   ├── config/                # Environment and database configuration
│   │   ├── integration/           # Database-backed API regression tests
│   │   ├── middleware/            # Authentication, CSRF, authorization and errors
│   │   ├── models/                # Mongoose models and indexes
│   │   ├── routes/                # Versioned REST endpoints
│   │   ├── services/              # Mail, storage, SLA and real-time services
│   │   └── utils/
│   ├── .env.example               # Sanitized server configuration template
│   └── package.json
├── docs/                          # Architecture, deployment and feature documentation
├── specifications/                # Approved product specifications
├── qa-screenshots/                # Local visual-QA evidence
├── render.yaml                    # Render API and SLA Cron blueprint
├── package.json                   # npm workspace commands
└── README.md
```

## Local setup

### Prerequisites

- Node.js 20.19 or newer.
- npm and access to a MongoDB deployment. Transactions require a replica set (Atlas satisfies this).
- Optional Cloudinary credentials to exercise attachments against the real storage provider.
- Optional provider credentials and verified sender to exercise real email delivery. Development preview mode does not require a purchased domain.

### Install and configure

```bash
git clone https://github.com/developerkrish121/SupportDesk.git
cd SupportDesk
npm ci
cp server/.env.example server/.env
cp client/.env.example client/.env
```

On Windows, copy the two example files with File Explorer or `Copy-Item`. Keep all real environment files untracked.

Use safe local values and replace placeholders in `server/.env`. Never reuse production credentials locally.

### Server environment variables

| Variable                      | Requirement                                                           | Purpose / safe local example                                                               |
| ----------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `NODE_ENV`                    | Optional; defaults to `development`                                   | `development`                                                                              |
| `PORT`                        | Optional; defaults to `4000`                                          | `4000`                                                                                     |
| `MONGODB_URI`                 | Required                                                              | Explicit development database URI, for example `mongodb://127.0.0.1:27017/supportdesk_dev` |
| `APP_ORIGIN`                  | Required                                                              | Browser origin, `http://localhost:5173`                                                    |
| `API_ORIGIN`                  | Required                                                              | API origin, `http://localhost:4000`                                                        |
| `TRUST_PROXY_HOPS`            | Optional locally; production must be at least `1`                     | `0` locally                                                                                |
| `COOKIE_SAME_SITE`            | Optional; defaults to `lax`                                           | `lax` locally; production depends on origin topology                                       |
| `COOKIE_DOMAIN`               | Optional                                                              | Omit for host-only cookies; do not set an empty value                                      |
| `SESSION_SECRET`              | Optional only in development; required in production                  | A unique random value of at least 32 characters                                            |
| `SESSION_TTL_HOURS`           | Optional; defaults to `168`                                           | Session lifetime in hours                                                                  |
| `EMAIL_PROVIDER_API_KEY`      | Optional outside production; required with `EMAIL_FROM` in production | Server-only provider credential                                                            |
| `EMAIL_FROM`                  | Optional outside production; required with the provider in production | Verified sender identity                                                                   |
| `EMAIL_API_URL`               | Optional                                                              | Defaults to `https://api.resend.com/emails`                                                |
| `ATTACHMENT_STORAGE_PROVIDER` | Optional; set to enable real storage                                  | `cloudinary`                                                                               |
| `CLOUDINARY_CLOUD_NAME`       | Required when Cloudinary is enabled                                   | Server-only Cloudinary cloud name                                                          |
| `CLOUDINARY_API_KEY`          | Required when Cloudinary is enabled                                   | Server-only API key                                                                        |
| `CLOUDINARY_API_SECRET`       | Required when Cloudinary is enabled                                   | Server-only API secret                                                                     |

Without mail-provider configuration, development creates a local preview response for supported verification workflows; production refuses incomplete email configuration. Without a fully configured storage provider, attachment operations fail safely rather than exposing a public fallback.

### Client environment variables

| Variable          | Requirement                                                         | Purpose / safe local example |
| ----------------- | ------------------------------------------------------------------- | ---------------------------- |
| `VITE_API_ORIGIN` | Required for production builds; development has a localhost default | `http://localhost:4000`      |

`VITE_*` values are bundled into public browser code. Never place credentials or secrets in them.

### Test database configuration

Database integration tests use an untracked `server/.env.test` and require the explicit database name `supportdesk_test`. The cleanup guard validates both the configured and connected database names before deleting test data and refuses development or production databases.

Do not point automated integration tests at `supportdesk_dev`. A MongoDB replica set is required for transaction-backed scenarios; CI provisions an ephemeral MongoDB replica set automatically.

## Running the application

Start the client and API together from the repository root:

```bash
npm run dev
```

Or run them independently:

```bash
npm run dev:server
npm run dev:client
```

The default local origins are:

- Client: <http://localhost:5173>
- API: <http://localhost:4000>
- Health: <http://localhost:4000/api/v1/health>
- Readiness: <http://localhost:4000/api/v1/readiness>

Readiness returns an unavailable status until MongoDB is connected. The SLA evaluator can also be invoked through the existing server workspace script when validating scheduled processing; normal development does not require a separate Socket.IO process.

## Testing and quality

Run the complete repository checks from the root:

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
npm audit --omit=dev
```

Useful workspace-specific commands include:

```bash
npm test -w client
npm test -w server
npm run typecheck -w client
npm run typecheck -w server
npm run build -w client
npm run build -w server
```

Current verified automated coverage is **165 passing tests**:

- **84 frontend tests** covering routes, roles, interaction states, responsive components, authentication/onboarding, tickets, Knowledge Base, notifications, administration, SLA, reporting, and error handling.
- **81 backend tests** covering API behavior and MongoDB persistence, including authentication, CSRF, session revocation, tenant isolation, assignment visibility, internal-note privacy, attachment authorization, SLA evaluation, Knowledge Base, CSAT, invitations, and real-time authorization.

GitHub Actions executes the exact repository test command on Linux with an ephemeral MongoDB 8 replica set. The CI workflow also runs formatting, linting, TypeScript checks, both production builds, and the production-dependency audit. The latest workflow on the documented repository state passed.

A completed Edge-based QA pass exercised core Admin, Agent, and Customer workflows, but the repository does not yet contain a reusable committed browser-E2E framework. Do not interpret component/API coverage as proof of every production integration.

## Security model

- Passwords are hashed with Argon2id.
- Authentication uses opaque, database-backed, expiring sessions; raw session tokens are not stored.
- Verification, password-reset, and invitation tokens are hashed, expiring, and single-use.
- State-changing requests require a per-session CSRF value in addition to the HTTP-only session cookie.
- Production cookies are secure and configurable for the deployed cross-origin topology.
- Credentialed CORS accepts the exact configured application origin—never a wildcard.
- Helmet headers, rate limits, bounded request bodies, validation, normalized identifiers, and safe error responses reduce common API risks.
- Workspace membership, role, ticket ownership/assignment, message visibility, and attachment access are checked server-side.
- Agent access has no shared unassigned queue and cannot be expanded by changing route or query identifiers.
- Private attachment object keys and Cloudinary credentials never reach the browser; downloads pass through authorized API handling.
- Logout, password reset, membership deactivation, and other revocation paths invalidate reusable access and disconnect affected sockets.
- Integration cleanup is hard-guarded to `supportdesk_test`.

Security controls reduce risk but do not replace production secret rotation, least-privilege Atlas and Cloudinary accounts, dependency monitoring, backups, or deployment smoke testing.

## Screenshots

### Public experience

![SupportDesk public landing page](qa-screenshots/module10/public/landing-1440.png)

### Admin ticket queue

![Populated Admin ticket queue with search and filters](qa-screenshots/module3-populated/admin-queue-1440.png)

### Customer ticket detail on mobile

![Customer ticket detail at a mobile viewport](qa-screenshots/module4/customer-detail-390.png)

The repository's visual-QA directory contains additional role and viewport evidence. Screenshots use local QA data and must not be treated as live production records.

## Deployment

### Verified public endpoints

- Frontend: <https://supportdesk-jet.vercel.app>
- Backend: <https://supportdesk-9638.onrender.com>
- Health: <https://supportdesk-9638.onrender.com/api/v1/health>
- Readiness: <https://supportdesk-9638.onrender.com/api/v1/readiness>

HTTPS responses from the frontend, health endpoint, and readiness endpoint have been independently checked; readiness reported MongoDB connected. Authenticated production role workflows and third-party delivery paths were not exercised with production data.

### Production origins

```dotenv
API_ORIGIN=https://supportdesk-9638.onrender.com
APP_ORIGIN=https://supportdesk-jet.vercel.app
VITE_API_ORIGIN=https://supportdesk-9638.onrender.com
```

`VITE_API_ORIGIN` does not include `/api/v1`; the client appends the API prefix.

### Hosting topology

- **Vercel:** root directory `client`, build command `npm run build`, output directory `dist`.
- **Render web service:** root build `npm ci && npm run build -w server`, start `npm run start -w server`, readiness health check.
- **Render Cron Job:** builds the server workspace and runs the SLA evaluator every five minutes (`*/5 * * * *`).
- **MongoDB Atlas:** application persistence and transactions.
- **Cloudinary:** authenticated private attachment storage; credentials belong only on the server.
- **Email provider:** provider-backed authentication and invitation mail; acceptance by the provider is not confirmation of inbox delivery.

Follow [the deployment checklist](docs/DEPLOYMENT.md) before changing production configuration. The checklist covers cross-site cookies, proxy trust, exact-origin CORS, Cloudinary, provider email, SLA scheduling, backups, rollback, and manual post-deploy verification.

## Project status and limitations

The Phase 0–10 product scope and subsequent UI modules are implemented in the repository. Automated frontend and backend suites pass on the latest verified state, and the public frontend plus API health/readiness endpoints respond successfully.

Remaining limitations and verification boundaries:

- End-to-end production authentication, cross-site cookies/CSRF, Resend inbox delivery, Cloudinary transfer and cleanup, multi-user authenticated Socket.IO, and SLA Cron run history still require live production smoke evidence.
- Socket.IO rooms are process-local; horizontal API scaling requires sticky routing and a shared adapter.
- There is no committed reusable browser-E2E suite even though targeted local browser QA has been performed.
- Business-hour calendars, AI assistance, billing, and email-to-ticket ingestion are outside the approved scope.
- Render scheduling availability and cost depend on the selected Render plan.

Approved requirements remain under [`specifications/SupportDesk_Specifications_v1.0`](specifications/SupportDesk_Specifications_v1.0/). Portfolio-safe presentation guidance is in [docs/PORTFOLIO.md](docs/PORTFOLIO.md).

## Future improvements

- Add a maintainable cross-browser E2E suite for the highest-risk production workflows.
- Add a shared Socket.IO adapter and sticky-session strategy before horizontal scaling.
- Add business-calendar-aware SLA calculations if the product scope expands.
- Automate deployment smoke tests that use isolated, reversible QA records.
- Add operational dashboards for mail, storage, Cron, and socket delivery health.
- Perform recurring accessibility and dependency-security audits.

These are improvement opportunities, not claims about current functionality.

## Contributing and license

Before proposing changes:

1. Read the approved specifications and relevant document under `docs/`.
2. Keep tenant authorization, session, CSRF, and test-database guards intact.
3. Use focused changes and add database-backed tests for persistence or authorization behavior.
4. Run formatting, lint, type checks, tests, builds, and `git diff --check`.
5. Never commit environment files, credentials, local QA accounts, browser profiles, or database exports.

This repository currently has no `LICENSE` file. Unless the owner adds one, no open-source license or permission should be inferred.

## Contact

- Repository: [developerkrish121/SupportDesk](https://github.com/developerkrish121/SupportDesk)
- Maintainer profile: [developerkrish121](https://github.com/developerkrish121)

For security-sensitive reports, contact the repository owner privately rather than publishing credentials, tokens, or exploitable details in an issue.
