# SupportDesk --- Application Flow

**Version:** 1.0\
**Status:** Draft for user review --- not approved for implementation

## 1. Application entry points

-   Marketing/landing page: explains SupportDesk and provides
    sign-in/registration entry points.
-   Admin registration: creates an admin identity and then a workspace.
-   Agent invitation acceptance: joins an existing workspace with the
    Agent role.
-   Customer portal: workspace-specific registration and sign-in.
-   Staff application: admin and agent workspace dashboard.
-   Customer application: customer ticket portal.

## 2. Identity and role assignment rules

### Admin

1.  User chooses Create a workspace.
2.  User registers with name, email and password.
3.  Email verification is completed.
4.  User submits workspace name and desired slug.
5.  Server creates the workspace and an Admin membership in one
    controlled operation.
6.  User enters the workspace dashboard.

The client cannot choose an arbitrary workspace role. The server assigns
Admin only as part of the verified workspace-creation operation.

### Agent

1.  Admin enters an agent email in workspace member management.
2.  Server creates an expiring invitation with a hashed token and sends
    the invitation link.
3.  Invitee opens the link.
4.  If no account exists, invitee registers; if an account exists,
    invitee signs in.
5.  Server validates token, email match, expiry and unused state.
6.  Server creates Agent membership and consumes the invitation.
7.  Agent enters the invited workspace.

An agent cannot self-register into an arbitrary workspace or select
Admin.

### Customer

1.  Customer opens `/w/:workspaceSlug` or the workspace's customer
    portal URL.
2.  Customer registers or signs in.
3.  Server resolves the workspace by slug.
4.  Server creates or validates Customer membership for that workspace.
5.  Customer enters the portal and sees only their own tickets.

## 3. Route map

Illustrative routes; exact route naming may be adjusted during
implementation.

### Public routes

-   `/`
-   `/login`
-   `/register/admin`
-   `/register/customer/:workspaceSlug`
-   `/invite/accept`
-   `/verify-email`
-   `/forgot-password`
-   `/reset-password`
-   `/w/:workspaceSlug`

### Staff routes

-   `/app/:workspaceSlug/dashboard`
-   `/app/:workspaceSlug/tickets`
-   `/app/:workspaceSlug/tickets/:ticketId`
-   `/app/:workspaceSlug/team`
-   `/app/:workspaceSlug/settings`

### Customer routes

-   `/portal/:workspaceSlug`
-   `/portal/:workspaceSlug/tickets`
-   `/portal/:workspaceSlug/tickets/new`
-   `/portal/:workspaceSlug/tickets/:ticketId`
-   `/portal/:workspaceSlug/profile`

All protected routes require server-verified session and membership.
Frontend route guards improve UX but are not security controls.

## 4. Admin journey

1.  Visit landing page.
2.  Select Create workspace.
3.  Complete registration and email verification.
4.  Create workspace name and slug.
5.  Arrive at admin dashboard.
6.  View onboarding checklist.
7.  Invite first agent.
8.  Agent accepts invitation.
9.  Admin reviews team membership.
10. Admin can open ticket inbox and configure basic workspace profile.

Failure states: - Email already registered: offer sign-in or password
reset. - Slug unavailable: request another slug. - Expired invitation:
show a safe expiry message and ask admin to resend. - Deactivated
account: deny access and provide support guidance. - Workspace
unavailable: show a neutral not-found state.

## 5. Agent journey

1.  Receive invitation.
2.  Open invitation link.
3.  Register or sign in.
4.  Accept invitation.
5.  Enter agent dashboard.
6.  View assigned tickets and permitted workspace queue.
7.  Open ticket.
8.  Review customer conversation and ticket history.
9.  Send public reply or internal note.
10. Change status or priority within permissions.
11. Return to inbox.

## 6. Customer journey

1.  Open workspace support portal.
2.  Register or sign in.
3.  View own ticket list.
4.  Select Create ticket.
5.  Enter subject, description and category.
6.  Submit ticket.
7.  See confirmation and ticket reference.
8.  Open ticket detail.
9.  Reply to staff messages.
10. Track status and updates.

Customer must not see assignee-only operational fields, private notes,
internal activity metadata or other customers' tickets.

## 7. Ticket lifecycle flow

``` text
Customer creates ticket
        |
        v
       OPEN
        |
        | Agent begins work
        v
   IN_PROGRESS
      /     \
     /       \
Waiting      Issue solved
customer         |
    |            v
    v         RESOLVED
 PENDING          |
    |             | Customer reply/reopen policy
    |             v
    +--------> IN_PROGRESS
                  |
                  | Staff closes
                  v
                CLOSED
```

The exact allowed transitions are enforced by a server-side transition
table. A customer may reply but cannot directly set staff-controlled
status values.

## 8. Ticket detail interaction flow

Staff view: - Header: ticket number, subject, status, priority. - Main
area: conversation timeline. - Composer: public reply / internal note
mode. - Side panel: requester, assignee, category and timestamps. -
Activity history: assignment and status changes.

Customer view: - Header: ticket reference, subject and customer-visible
status. - Main area: public messages only. - Composer: public reply
only. - No staff-only side panel or internal history.

## 9. Polling behavior

-   Ticket list polls only while visible and active.
-   Ticket detail polls for new public messages and permitted status
    changes.
-   Polling pauses when the page is hidden or unmounted.
-   After a successful reply or status change, the relevant query is
    invalidated/refetched.
-   Errors use backoff and do not create rapid retry loops.
-   The UI indicates when data is refreshing without blocking the whole
    page.

## 10. Notification flow

Initial release: - Assignment creates an in-app notification for the
assigned agent. - New public reply creates an in-app notification for
the relevant recipient(s). - Notifications link to the authorized ticket
route. - Mark-as-read is an authenticated operation scoped to the
recipient.

Later release: - Email notifications are sent asynchronously. -
Duplicate delivery is prevented through idempotency keys or event
identifiers.

## 11. Permission matrix

  ----------------------------------------------------------------------------
  Action                           Admin              Agent           Customer
  ------------------- ------------------ ------------------ ------------------
  Create workspace                   Yes                 No                 No

  Invite/deactivate                  Yes                 No                 No
  agents

  View all workspace                 Yes     Policy-limited                 No
  tickets

  View assigned                      Yes                Yes                 No
  tickets

  Create customer               Optional                 No                Yes
  ticket                 test/admin path

  Reply publicly                     Yes                Yes        Own tickets

  Add internal note                  Yes                Yes                 No

  Assign/reassign                    Yes      Configurable;                 No
  ticket                                       initially no

  Change priority                    Yes Yes, if authorized                 No

  Change staff status                Yes Yes, if authorized                 No

  View own ticket                    Yes  Yes if authorized                Yes

  View another            Yes, workspace      If authorized                 No
  customer's ticket                scope

  View internal notes                Yes  Yes if authorized                 No

  Manage workspace                   Yes                 No                 No
  settings
  ----------------------------------------------------------------------------

Admin access to customer tickets is workspace-wide. Agent access policy
must be explicit; initial recommendation is agents can view the shared
queue but only authorized staff can perform assignment and status
operations.

## 12. Error and recovery flows

-   Session expired: return to sign-in and preserve a safe return path.
-   Permission denied: show an access-denied page without leaking
    resource existence.
-   Resource not found: return a consistent not-found response.
-   Network failure: retain unsent composer text locally in component
    state and allow retry; do not silently duplicate submissions.
-   Duplicate form submission: disable while pending and use server-side
    idempotency where needed.
-   Poll failure: show last-updated time and retry with backoff.
-   Upload failure (post-launch): retain draft metadata and allow retry;
    do not create broken attachment references.

## 13. Navigation model

Staff sidebar: - Overview - Tickets - Team (Admin only) - Reports
(post-launch) - Settings (Admin only)

Staff top bar: - Workspace switcher (if multi-workspace UI is enabled) -
Search - Notifications - Profile menu

Customer navigation: - Workspace logo/name - My tickets - Create
ticket - Profile and sign out

## 14. Flow acceptance criteria

-   Admin can create a workspace without selecting a role manually.
-   Agent invitation cannot be accepted by a different email address.
-   Customer cannot enumerate or open another customer's ticket by
    changing an ID.
-   Agent cannot access another workspace by changing a slug or ID.
-   Internal notes never appear in customer routes or API payloads.
-   Invalid ticket transitions are rejected by the API.
-   Polling stops when the relevant view is no longer active.

## 15. Approval

This flow document is a draft and requires user approval before
implementation.
