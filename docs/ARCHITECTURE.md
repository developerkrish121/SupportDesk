# SupportDesk architecture

## System and authentication

```mermaid
flowchart TB
  SPA[React/Vite SPA] -->|REST + secure cookies + CSRF| API[Express]
  SPA <-->|Cookie-authenticated Socket.IO| API
  API --> DB[(MongoDB)]
  API -->|Authenticated raw assets| Cloudinary[(Cloudinary)]
  API --> Mail[Email provider]
  Worker[Render SLA Cron] --> DB
```

The browser contains public configuration only. Express owns authentication,
validation, authorization, persistence, file proxying, and safe DTOs. Login
creates an opaque database session and returns an HTTP-only session cookie plus
a readable CSRF cookie. New Admin and Customer registrations are active
immediately and do not depend on email delivery. Passwords use Argon2id; raw
session, legacy verification, invitation, and reset tokens are not stored.

## Tenant isolation

Protected workspace operations load an active membership using both workspace
and authenticated user. Admins scope tickets to the workspace, Agents add their
membership as assignee, and Customers add their membership as owner. Supplied
resource IDs never replace these predicates. Socket subscriptions repeat the
same checks before joining server-generated rooms.

## Ticket lifecycle

```mermaid
stateDiagram-v2
  [*] --> Open
  Open --> InProgress
  InProgress --> Pending
  Pending --> InProgress
  InProgress --> Resolved
  Pending --> Resolved
  Resolved --> InProgress: Customer reopens
  Resolved --> Closed: Admin closes
  Closed --> [*]
```

Transitions are server-enforced and audited. Closed is terminal. A Customer
public reply atomically reopens a resolved ticket.

## Visibility and private files

```mermaid
flowchart LR
  Message -->|Public| Admin
  Message -->|Public| AssignedAgent
  Message -->|Public| TicketCustomer
  Message -->|Internal note| StaffOnly[Admin + assigned Agent]
```

Customer queries exclude internal notes before pagination. Attachments inherit
the parent message's visibility. The API validates count, size, extension,
declared MIME, and actual content; uploads use opaque Cloudinary public IDs with
the `authenticated` delivery type. Downloads are
authorized and streamed with private no-store headers. Failed persistence after
upload triggers best-effort object cleanup.

## Real-time flow

```mermaid
sequenceDiagram
  participant C as Client
  participant A as REST API
  participant D as MongoDB
  participant S as Socket.IO
  C->>A: Authenticated mutation
  A->>D: Commit
  A->>S: Safe event to authorized room
  S-->>C: Message/ticket/notification signal
  C->>A: REST resynchronization
```

Public and staff ticket rooms separate Customer-visible messages from internal
notes. User rooms carry notifications and assignment updates; workspace rooms
are Admin-only. Logout disconnects that session, reassignment removes the old
Agent, and reconnecting subscriptions are reauthorized.

## SLA flow

Tickets snapshot an active versioned policy. A first staff public reply satisfies
first response once. Pending pauses resolution time and resuming restores the
remaining duration. A separate idempotent Cron persists uniquely keyed warnings,
breaches, failures, and notifications.
