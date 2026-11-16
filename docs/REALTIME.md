# Real-time communication

SupportDesk uses Socket.IO on the existing API HTTP server. REST remains the
authoritative mutation and recovery interface; sockets only distribute changes
that have already committed to MongoDB.

## Connection and authentication

The endpoint uses `/api/v1/socket.io`, which is inside the path of the existing
HTTP-only `supportdesk_session` cookie. The handshake accepts credentials only
from the configured exact `APP_ORIGIN`. It validates the same opaque,
database-backed session used by Express and rejects missing, expired, revoked,
or inactive-user sessions. Connected sessions are rechecked every minute.

Clients never submit user IDs, roles, authentication tokens, or room names.
Payloads are capped at 16 KB and the server accepts only the documented
subscription events.

## Rooms and authorization

Room names are generated only by the server:

- `user:<userId>` for user-scoped notification signals.
- `workspace:<workspaceId>` for active Admin workspace updates.
- `ticket:<ticketId>:public` for an authorized ticket conversation.
- `ticket:<ticketId>:staff` for Admins and the currently assigned Agent.

Every subscription reloads active membership and ticket access from MongoDB.
Admins can access workspace tickets, Agents only their assigned tickets, and
Customers only their own tickets. Reassignment immediately removes the former
Agent's sockets from both ticket rooms. Reconnection repeats authorization.

## Events

- `message:created`: a persisted public reply, or an internal note delivered
  only to the staff room. Attachment payloads contain safe metadata only;
  downloads remain authenticated REST requests.
- `ticket:updated`: signals persisted status, priority, or assignment changes.
  Clients reload the authoritative ticket and list state.
- `notification:updated`: user-scoped signal for persisted notification or
  read-state changes. Clients reload the authoritative notification list and
  unread count.

Clients emit only `workspace:subscribe`, `ticket:subscribe`, and
`ticket:unsubscribe`. Ticket and message mutations are not accepted through
Socket.IO.

## Recovery and fallback

The React client owns one lazy singleton connection. Components register and
remove exact listeners during their lifecycle. On initial connection and every
reconnection, active subscriptions are re-authorized and REST state is fetched
to recover missed events. Conversation polling runs every ten seconds only
while the socket is disconnected and the page is visible; overlapping loads
and duplicate message IDs are suppressed.

## Deployment

Socket.IO shares the existing Render web service, port, CORS origin, and
credentials. No additional service or environment variable is required.
WebSocket upgrades must reach the existing backend service.

The backend and frontend deployments are reported as present, but a live
multi-user Socket.IO smoke test has not been evidenced. Verify connection,
reconnection, logout, reassignment, public-message delivery, internal-note
privacy, notification refresh, and disconnected polling using the exact Render
and Vercel production origins.

Rooms and delivery are instance-local. The current configuration therefore
supports the existing single backend instance only. Horizontal scaling would
require sticky routing plus a tested shared Socket.IO adapter (for example,
Redis); multi-instance delivery is not currently supported.
