# Customer feedback and CSAT

Customers may submit one immutable rating from 1–5, with an optional 2,000-character comment, for a ticket they own while it is Resolved. Submission does not change ticket status, SLA state, assignment, activity, or notifications. Reopening and resolving again never permits a second response.

Authorized assigned Agents and workspace Admins see feedback through the existing ticket-detail authorization path. Customers see only feedback on their own ticket. Admin-only workspace routes provide paginated records and UTC analytics; no editing or deletion APIs exist.

`POST /api/v1/workspaces/:workspaceId/tickets/:ticketId/feedback` submits feedback. `GET /api/v1/workspaces/:workspaceId/feedback` lists Admin-visible records with date, rating, ticket, and pagination filters. `GET /api/v1/workspaces/:workspaceId/feedback/analytics` returns total responses, average customer rating, positive feedback rate (ratings 4–5 divided by responses), a zero-filled 1–5 distribution, and UTC trends.

The Feedback collection has a unique ticket index plus workspace/customer/date and workspace/rating/date indexes. Integration tests use only the guarded `supportdesk_test` database and cover ownership, CSRF, eligibility, concurrency, immutability, ticket-scope visibility, tenant isolation, filters, and analytics.

The Admin feedback list supports bounded server-side search by ticket number or subject, rating, ticket status, category, UTC date range, and pagination. Search first resolves ticket IDs within the authenticated workspace; customer email addresses are not returned.

Dashboard response and resolution averages use elapsed time from ticket creation to the persisted completed milestone and exclude tickets without that milestone. SLA compliance uses persisted ticket snapshot outcomes, with `met / (met + breached)` and a null percentage when the denominator is zero. Period CSAT is the average of submitted 1–5 ratings; positive CSAT is ratings 4–5 divided by responses. Ticket volume and performance cohorts use ticket creation time, while CSAT uses feedback submission time. Current backlog is intentionally a current-state count rather than a period cohort.

Historical assignment ownership is not recorded with enough detail to attribute response and resolution performance reliably after reassignment. The dashboard therefore reports current Agent workload and assignment events, but does not rank Agents or claim historical per-Agent performance.
