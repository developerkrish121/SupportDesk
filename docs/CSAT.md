# Customer feedback and CSAT

Customers may submit one immutable rating from 1–5, with an optional 2,000-character comment, for a ticket they own while it is Resolved. Submission does not change ticket status, SLA state, assignment, activity, or notifications. Reopening and resolving again never permits a second response.

Authorized assigned Agents and workspace Admins see feedback through the existing ticket-detail authorization path. Customers see only feedback on their own ticket. Admin-only workspace routes provide paginated records and UTC analytics; no editing or deletion APIs exist.

`POST /api/v1/workspaces/:workspaceId/tickets/:ticketId/feedback` submits feedback. `GET /api/v1/workspaces/:workspaceId/feedback` lists Admin-visible records with date, rating, ticket, and pagination filters. `GET /api/v1/workspaces/:workspaceId/feedback/analytics` returns total responses, average customer rating, positive feedback rate (ratings 4–5 divided by responses), a zero-filled 1–5 distribution, and UTC trends.

The Feedback collection has a unique ticket index plus workspace/customer/date and workspace/rating/date indexes. Integration tests use only the guarded `supportdesk_test` database and cover ownership, CSRF, eligibility, concurrency, immutability, ticket-scope visibility, tenant isolation, filters, and analytics.
