# SupportDesk deployment guide

## Current deployment record

The backend and frontend URLs were independently exercised during the final
read-only smoke check. The frontend, API health, and API readiness returned
HTTPS 200; readiness reported MongoDB connected. Exact production-origin CORS
returned credentials headers, an unrelated origin received no allow-origin
header, and an unauthenticated Socket.IO namespace connection was rejected.
Authenticated production workflows were intentionally not created or mutated.

| Service       | Status                                  | Public URL                              |
| ------------- | --------------------------------------- | --------------------------------------- |
| Render API    | Health/readiness independently verified | <https://supportdesk-9638.onrender.com> |
| Vercel client | HTTPS load independently verified       | <https://supportdesk-jet.vercel.app>    |

These verified HTTPS origins must match `API_ORIGIN`, `APP_ORIGIN`, and
`VITE_API_ORIGIN` as described below.

## Prerequisites

- Node.js 20.19 or newer.
- MongoDB Atlas production cluster and least-privilege database user.
- Render for the API and SLA Cron Job.
- Vercel for the client.
- Email provider API key and verified sender for password-reset and Agent-invitation email.
- Separate production, development, and test databases.

## Environment variables

Backend names:

- NODE_ENV
- MONGODB_URI
- APP_ORIGIN
- API_ORIGIN
- SESSION_SECRET
- SESSION_TTL_HOURS
- TRUST_PROXY_HOPS
- COOKIE_SAME_SITE
- COOKIE_DOMAIN
- EMAIL_PROVIDER_API_KEY
- EMAIL_FROM
- EMAIL_API_URL
- ATTACHMENT_STORAGE_PROVIDER
- CLOUDINARY_CLOUD_NAME
- CLOUDINARY_API_KEY
- CLOUDINARY_API_SECRET

Production origin values:

```dotenv
API_ORIGIN=https://supportdesk-9638.onrender.com
APP_ORIGIN=https://supportdesk-jet.vercel.app
```

Use NODE_ENV=production and TRUST_PROXY_HOPS=1 on Render. COOKIE_SAME_SITE should be none when Vercel and Render are cross-site, or lax with same-site custom domains. COOKIE_DOMAIN is optional and should remain unset for host-only cookies.

Do not configure `COOKIE_DOMAIN` as an empty string: omit it entirely for
host-only cookies. Cross-site cookies require HTTPS, `Secure`, and
`SameSite=None`; browser third-party-cookie policies must be tested using the
actual deployed origins. Same-site custom domains are preferable when available.

The frontend requires the public HTTPS API origin:

```dotenv
VITE_API_ORIGIN=https://supportdesk-9638.onrender.com
```

VITE variables are public configuration and must never contain backend secrets.

Use separate secrets and database users for production and test. Do not copy local environment files into either hosting provider.

## MongoDB Atlas

Require TLS, allow access from the deployment environment, use a least-privilege user, and keep the database name explicit in MONGODB_URI. Confirm that the production URI does not reference the test or development database.

Review model indexes during a controlled deployment. Confirm unique indexes for workspace slugs, memberships, ticket numbers, SLA events, and SLA notifications before accepting traffic.

### Backup and recovery readiness

Enable Atlas Cloud Backup or continuous cloud backup when supported by the cluster tier. Snapshot frequency and retention must follow the required recovery point and retention policy. A practical starting point is daily snapshots retained for 7–30 days, with longer monthly retention where required.

Recovery procedure:

1. Restrict application writes.
2. Select the last verified snapshot before the incident.
3. Restore into a new cluster or database instead of overwriting the affected database.
4. Inspect collection counts, required indexes, representative workspaces, memberships, tickets, messages, SLA snapshots, and audit events.
5. Run read-only tenant-isolation and authentication smoke checks against the restored target.
6. Update the production connection string only after approval, then restart the API and Cron Job.
7. Monitor readiness, error logs, and SLA evaluator output.

Backups are not verified until a restore rehearsal succeeds. Atlas access, billing tier, retention, and restore permissions are manual prerequisites.

### Restore rehearsal evidence

Run the rehearsal from Atlas with an operator who has backup-view and restore
permissions. Never target the production cluster, `supportdesk_test`, or a
database used by an application. Prefer a new, access-restricted restore cluster
whose name includes the rehearsal date and change ticket. Keep application,
worker, and Cron credentials unavailable to that target.

Before starting, record without copying credentials or customer data:

1. The source cluster, snapshot timestamp, snapshot status, and applicable
   retention tier.
2. The approved recovery point objective (RPO), recovery time objective (RTO),
   and the incident timestamp the snapshot must precede.
3. The isolated restore target and the operator approving it.
4. Baseline collection names, document counts, and index names from an approved
   non-production reference where comparison is appropriate.

After Atlas reports the restore complete, connect with a dedicated read-only
rehearsal user and verify:

1. The restored database name is not a production, development, or automated
   test database.
2. Expected collections and index names are present, including unique tenant,
   membership, ticket-number, SLA-event, and notification indexes.
3. Collection counts are internally consistent and representative records can
   resolve their workspace, membership, ticket, message, SLA snapshot, and
   audit-event relationships.
4. Read-only tenant-isolation queries do not return records from another
   workspace, and authentication records retain password hashes, token hashes,
   expiry fields, and revocation state without exposing their values.
5. The elapsed restore time satisfies the approved RTO. Record the snapshot age
   at restore time to evaluate the RPO.

Store only sanitized evidence: timestamps, counts, index names, pass/fail
results, and the change ticket. Do not store connection strings, credentials,
tokens, message bodies, attachment identifiers, or customer data. Removing the
temporary restore target is a separate, explicitly approved Atlas operation.

Current repository evidence does not establish that Atlas Cloud Backup is
enabled, what retention policy is active, when the latest successful snapshot
completed, or that a restore rehearsal has passed. Production release approval
must treat those items, the RPO/RTO, restore owner, and rehearsal date as open
operational requirements until Atlas evidence is reviewed.

## Render API

- Repository root: project root.
- Build: npm ci && npm run build -w server
- Start: npm run start -w server
- Health check: /api/v1/readiness
- Liveness diagnostic: /api/v1/health

Readiness returns 503 until MongoDB is connected. Render terminates TLS; production cookies remain Secure. APP_ORIGIN must exactly match the frontend origin because credentialed CORS never uses a wildcard.

Only the exact production Vercel origin configured in `APP_ORIGIN` is accepted.
Vercel preview deployment origins are not automatically authorized. Socket.IO
uses the same origin and credentials policy on `/api/v1/socket.io` and needs no
separate Render service or port.

## Private attachment storage

SupportDesk uploads attachments as Cloudinary `raw` assets using the
`authenticated` delivery type. Authenticated assets cannot be fetched through an
unsigned public delivery URL.

Configure `ATTACHMENT_STORAGE_PROVIDER=cloudinary`, `CLOUDINARY_CLOUD_NAME`,
`CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` on the Render API service.
Never put these values in Vercel or a `VITE_*` variable. Local provider testing
requires them in the untracked `server/.env`; automated route tests use an
in-memory adapter and provider tests use a mock Cloudinary client.

Cloudinary stores opaque public IDs only; MongoDB stores workspace-scoped
metadata. PDF, PNG, JPG/JPEG, and UTF-8 TXT files are accepted, with a 5 MB
per-file and five-file per-message limit. The API validates filenames, declared
MIME types, and actual content before upload.

Downloads stream through the authenticated API after workspace, ticket,
assignment, parent-message, and visibility authorization. The server generates a
short-lived signed Cloudinary URL, fetches it server-to-server, and never returns
that URL, the opaque public ID, or credentials. Responses use verified content
types, attachment disposition, `nosniff`, and private no-store caching.

If upload or the following MongoDB transaction fails, the API attempts idempotent object cleanup. Cleanup failures are logged with request/message identifiers but without object keys or credentials. Missing objects return the same private not-found response used for unauthorized attachments.

## Vercel client

- Root directory: client
- Build command: npm run build
- Output directory: dist
- Configure VITE_API_ORIGIN before building.

`VITE_API_ORIGIN` must equal the verified HTTPS Render API origin without an
`/api/v1` suffix; the client appends that prefix. It is public configuration,
not a secret.

client/vercel.json provides SPA fallback and baseline browser headers. The client fails closed at runtime if a production build lacks its API origin.

## SLA Cron Job

- Type: Render Cron Job.
- Repository root: project root.
- Build: npm ci && npm run build -w server
- Command: npm run sla:evaluate -w server
- Schedule: every five minutes.
- Environment: the same production validation and database variables as the API.

Never run the evaluator inside the API process. Inspect each execution for a successful completion message. A non-zero exit or safe failure message requires investigation; per-ticket failures remain persisted for retry.

The repository blueprint is configuration evidence only; no Render Runs-page
history was available during final QA. Render documents a minimum monthly
charge of $1 per Cron Job service and does not provide free Cron compute.
Therefore the evaluator is **configured but operationally unverified**, and the
current design cannot satisfy a strict free/no-payment-card requirement without
an approved alternative scheduler. Do not expose an unauthenticated evaluator
endpoint as a workaround.

## Post-deployment smoke tests

1. Verify health returns 200 and readiness returns 200.
2. Confirm an unauthorized origin receives no CORS authorization header.
3. Register and verify a non-sensitive staging Admin account.
4. Sign in, refresh the session, and sign out; inspect Secure, HttpOnly, and SameSite cookie flags.
5. Create a workspace and invite an Agent using staging-only identities.
6. Verify Admin, assigned-Agent, Customer, internal-note, dashboard, and cross-workspace boundaries.
7. Create a staging ticket and public/internal messages with each supported attachment type; verify Customer internal-note and cross-workspace downloads return not found.
8. Confirm SLA snapshot creation and one Cron execution.
9. Confirm unexpected-error logs contain a request ID without bodies or credentials.

## Rollback

Retain the previous Render and Vercel deployments. Roll back application versions before changing database state. Restore Atlas only for data corruption, using the separate-restore process above.

Production attachment readiness requires configured Cloudinary credentials and
successful deployed upload/download, unsigned-access, cleanup, and authorization
smoke tests.

## Release evidence checklist

Do not mark an item complete without provider configuration evidence and a
successful smoke test using non-sensitive staging data.

| Prerequisite                | Repository status                      | Required manual evidence                                                            |
| --------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------- |
| Render backend              | Deployed; readiness user-verified      | Verify health and review safe logs                                                  |
| Vercel frontend             | Deployed; live workflow unverified     | Verify the built `VITE_API_ORIGIN`                                                  |
| Atlas production            | Connected per readiness                | Confirm least-privilege user, explicit DB, network rule, backups, restore rehearsal |
| Cloudinary                  | Adapter and documentation prepared     | Authenticated asset plus live authorized, unsigned, and unauthorized transfer tests |
| Production email            | Adapter and validation prepared        | Verified sender and delivered reset/invitation messages                             |
| SLA Cron                    | Blueprint prepared; paid Cron required | Successful scheduled execution and idempotency/log review                           |
| Cross-origin authentication | Implemented locally                    | Live Secure/SameSite cookie, CSRF, refresh, and logout checks                       |
| Socket.IO                   | Implemented and locally integrated     | Two-user WebSocket, reconnect, reassignment, logout, and privacy checks             |

### Deployment order

1. Provision Atlas production access and backups; rehearse a separate-target restore.
2. Configure a Cloudinary product environment and server-only API credentials.
3. Configure the verified email sender and provider credential.
4. Deploy Render with the exact Vercel `APP_ORIGIN`; verify health/readiness.
5. Deploy Vercel with the HTTPS Render `VITE_API_ORIGIN`.
6. Verify cross-origin session cookies and CSRF before creating demo data.
7. Configure and observe the SLA Cron against the production database.
8. Run role, attachment, email, and two-browser Socket.IO smoke tests.
9. Capture screenshots only after removing test tokens and sensitive data.
