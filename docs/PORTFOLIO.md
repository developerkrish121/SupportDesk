# Portfolio and demo guide

## Screenshot checklist

Use fictional names and `example.test` addresses in one consistent demo
workspace. Never show cookies, tokens, connection strings, environment files,
provider credentials, or real customer data.

1. Login page.
2. Admin dashboard with populated analytics.
3. Agent dashboard with assigned workload only.
4. Customer ticket portal.
5. Ticket details, public conversation, and safe attachment metadata.
6. Staff internal-note composer and note styling.
7. Assignment, priority, and status controls.
8. SLA policy management and reporting indicators.
9. Knowledge Base browse/search and Admin lifecycle controls.
10. CSAT submission and Admin analytics.
11. Notifications and a two-browser real-time update demonstration.

These application views can be captured locally with clean demo data. Render
and Vercel are reported as deployed, but evidence of cross-origin cookies,
Cloudinary transfers, email, Cron, and multi-user WebSockets remains pending
until those workflows are explicitly tested.

Verified deployment URLs:

- Frontend: <https://supportdesk-jet.vercel.app>
- Backend: <https://supportdesk-9638.onrender.com>

## ATS-friendly resume entry

**SupportDesk — Multi-tenant customer support SaaS**
React, TypeScript, Express, MongoDB, Socket.IO, Cloudinary, Render, Vercel

- Built workspace-scoped Admin, assigned-Agent, and Customer workflows with
  server-enforced tenant and resource authorization.
- Implemented opaque sessions, Argon2id credentials, CSRF, exact-origin CORS,
  revocation, immediately active registration, and hashed reset/invitation
  tokens.
- Delivered real-time conversations, ticket signals, and user notifications
  with recovery and privacy-separated staff rooms.
- Added private attachment proxying, versioned SLAs, Knowledge Base publishing,
  dashboards, and CSAT analytics.
- Verified 160 database-independent tests: 89 frontend and 71 backend
  non-Atlas. All 48 guarded Atlas integration tests passed before the immediate
  registration-activation change; affected Phase 1 coverage awaits a guarded
  rerun.
- Added a guarded Playwright foundation with partial Admin browser coverage;
  Agent and Customer browser suites remain pending.

## Repository description

Multi-tenant support desk SaaS with role-scoped tickets, private conversations
and files, SLAs, analytics, Knowledge Base, CSAT, and authenticated real-time
updates.

## Portfolio description

SupportDesk demonstrates production-oriented tenant isolation across REST,
database queries, private downloads, and Socket.IO rooms. It includes session
revocation, CSRF, SLA jobs, auditable transitions, file validation, recovery,
and guarded integration testing.

## Two-to-three-minute walkthrough

1. Explain the three roles and server-enforced ticket scope.
2. Create and assign a ticket as Admin; show SLA and activity history.
3. Reply as Agent, add an internal note, and demonstrate Customer privacy.
4. Show a real-time public reply/notification in a second browser.
5. Browse a published article, resolve the ticket, and submit CSAT.
6. Close on security architecture, automated tests, and honest live limitations.
