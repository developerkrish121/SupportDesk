# SupportDesk deployment guide

## Prerequisites

- Node.js 20.19 or newer.
- MongoDB Atlas production cluster and least-privilege database user.
- Render for the API and SLA Cron Job.
- Vercel for the client.
- Email provider API key and verified sender for authentication email.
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
- R2_ACCOUNT_ID
- R2_ACCESS_KEY_ID
- R2_SECRET_ACCESS_KEY
- R2_BUCKET_NAME

Use NODE_ENV=production and TRUST_PROXY_HOPS=1 on Render. COOKIE_SAME_SITE should be none when Vercel and Render are cross-site, or lax with same-site custom domains. COOKIE_DOMAIN is optional and should remain unset for host-only cookies.

The frontend requires VITE_API_ORIGIN containing the public HTTPS API origin. VITE variables are public configuration and must never contain backend secrets.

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

## Render API

- Repository root: project root.
- Build: npm ci && npm run build -w server
- Start: npm run start -w server
- Health check: /api/v1/readiness
- Liveness diagnostic: /api/v1/health

Readiness returns 503 until MongoDB is connected. Render terminates TLS; production cookies remain Secure. APP_ORIGIN must exactly match the frontend origin because credentialed CORS never uses a wildcard.

## Private attachment storage

SupportDesk uses a private Cloudflare R2 Standard bucket through its S3-compatible API. Create the bucket separately, leave public development URLs and public bucket access disabled, and create an API token scoped only to object read/write access for that bucket.

Configure `ATTACHMENT_STORAGE_PROVIDER=r2` and the four `R2_*` variables on the Render API service. The account endpoint is derived server-side as `https://<account-id>.r2.cloudflarestorage.com` with the R2 `auto` region. Never put these variables in Vercel or a `VITE_*` variable. Local attachment testing requires them in the untracked `server/.env`; automated tests use an in-memory adapter and require no R2 credentials.

The private bucket stores opaque object keys only; MongoDB stores workspace-scoped metadata. PDF, PNG, JPG/JPEG, and UTF-8 TXT files are accepted, with a 5 MB per-file and five-file per-message limit. The API validates filenames, declared MIME types, and actual content before upload.

Downloads stream through the authenticated API after workspace, ticket, assignment, parent-message, and visibility authorization. R2 keys, credentials, signed URLs, and permanent public URLs are never returned. Responses use verified content types, attachment disposition, `nosniff`, and private no-store caching.

If upload or the following MongoDB transaction fails, the API attempts idempotent object cleanup. Cleanup failures are logged with request/message identifiers but without object keys or credentials. Missing objects return the same private not-found response used for unauthorized attachments.

## Vercel client

- Root directory: client
- Build command: npm run build
- Output directory: dist
- Configure VITE_API_ORIGIN before building.

client/vercel.json provides SPA fallback and baseline browser headers. The client fails closed at runtime if a production build lacks its API origin.

## SLA Cron Job

- Type: Render Cron Job.
- Repository root: project root.
- Build: npm ci && npm run build -w server
- Command: npm run sla:evaluate -w server
- Schedule: every five minutes.
- Environment: the same production validation and database variables as the API.

Never run the evaluator inside the API process. Inspect each execution for a successful completion message. A non-zero exit or safe failure message requires investigation; per-ticket failures remain persisted for retry.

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

Production attachment readiness requires a private R2 bucket, a bucket-scoped token, and successful deployed upload/download smoke tests.

## Release evidence checklist

Do not mark an item complete without provider configuration evidence and a
successful smoke test using non-sensitive staging data.

| Prerequisite                | Repository status                  | Required manual evidence                                                          |
| --------------------------- | ---------------------------------- | --------------------------------------------------------------------------------- |
| Render backend              | Configuration prepared             | Deployment, health/readiness, and safe log review                                 |
| Vercel frontend             | Configuration prepared             | Deployment with the correct `VITE_API_ORIGIN`                                     |
| Atlas production            | Documentation prepared             | Least-privilege user, explicit DB, network rule, backup policy, restore rehearsal |
| Cloudflare R2               | Adapter and documentation prepared | Private bucket plus live authorized and unauthorized transfer tests               |
| Production email            | Adapter and validation prepared    | Verified sender and delivered verification/reset/invitation messages              |
| SLA Cron                    | Blueprint prepared                 | Successful scheduled execution and idempotency/log review                         |
| Cross-origin authentication | Implemented locally                | Live Secure/SameSite cookie, CSRF, refresh, and logout checks                     |
| Socket.IO                   | Implemented and locally integrated | Two-user WebSocket, reconnect, reassignment, logout, and privacy checks           |

### Deployment order

1. Provision Atlas production access and backups; rehearse a separate-target restore.
2. Create the private R2 bucket and bucket-scoped credentials.
3. Configure the verified email sender and provider credential.
4. Deploy Render with the exact Vercel `APP_ORIGIN`; verify health/readiness.
5. Deploy Vercel with the HTTPS Render `VITE_API_ORIGIN`.
6. Verify cross-origin session cookies and CSRF before creating demo data.
7. Configure and observe the SLA Cron against the production database.
8. Run role, attachment, email, and two-browser Socket.IO smoke tests.
9. Capture screenshots only after removing test tokens and sensitive data.
