# SupportDesk --- UI/UX Design Specification

**Version:** 1.0\
**Status:** Draft for user review --- not approved for implementation

## 1. Design direction

A professional, light-theme SaaS interface designed for clarity and
operational speed. The visual language should feel calm, structured and
trustworthy rather than decorative.

Principles: - Prioritize ticket content and action clarity. - Keep
navigation predictable across staff screens. - Use restrained color and
consistent spacing. - Use color plus text/icon for status and
priority. - Make destructive and irreversible actions explicit. -
Provide complete loading, empty, error and permission states. - Design
desktop-first for staff workflows, while keeping customer flows
mobile-friendly.

## 2. Visual system

### Color tokens

Proposed starting palette; exact values may be tuned after visual
review. - App background: `#F7F8FA` - Surface: `#FFFFFF` - Primary text:
`#172033` - Secondary text: `#667085` - Border: `#E4E7EC` - Primary
action: `#3157D5` - Success: `#16845B` - Warning: `#B7791F` - Danger:
`#C83D4D` - Info: `#2875B8`

Use semantic tokens rather than hard-coded colors inside individual
components. Maintain accessible contrast.

### Typography

-   Primary typeface: Inter or a system sans-serif fallback.
-   Page title: 24--28 px, semibold.
-   Section title: 16--18 px, semibold.
-   Body: 14--16 px.
-   Supporting metadata: 12--13 px.
-   Use consistent line height and avoid dense paragraphs in operational
    screens.

### Spacing and shape

-   Base spacing unit: 4 px.
-   Common spacing: 8, 12, 16, 24 and 32 px.
-   Card radius: 10--12 px.
-   Inputs/buttons: 8 px radius.
-   Borders are subtle; avoid excessive shadows.
-   Use a consistent icon set and icon sizing.

## 3. Application shell

### Staff shell

-   Left sidebar, approximately 240--256 px on desktop.
-   Top bar with workspace context, search, notifications and user menu.
-   Main content area with responsive max-width behavior.
-   Sidebar collapses to a drawer on small screens.
-   Active navigation is clearly indicated.

### Customer shell

-   Simpler workspace-branded header.
-   Clear "My tickets" and "Create ticket" actions.
-   Content column optimized for readability.
-   No staff navigation or operational controls.

## 4. Screen inventory

### Public and authentication

1.  Landing page
2.  Admin registration
3.  Customer registration
4.  Sign in
5.  Email verification result
6.  Forgot password
7.  Reset password
8.  Invitation acceptance

### Admin

1.  Workspace onboarding
2.  Admin dashboard
3.  Ticket inbox
4.  Ticket detail
5.  Team members
6.  Invite agent dialog
7.  Workspace settings
8.  Profile and security

### Agent

1.  Agent dashboard
2.  Assigned tickets
3.  Shared ticket queue (if permitted)
4.  Ticket detail
5.  Notifications

### Customer

1.  Workspace support landing
2.  Customer registration/sign in
3.  My tickets
4.  Create ticket
5.  Ticket detail and conversation
6.  Profile

## 5. Key screen specifications

### 5.1 Admin dashboard

Purpose: show operational state and provide shortcuts. Components: -
Greeting and workspace name. - KPI cards: Total, Open, In Progress,
Pending, Resolved. - Recent tickets table. - Ticket volume summary
(basic counts in initial release). - Quick actions: Invite agent, View
tickets. States: - New workspace onboarding empty state. - Loading
skeletons. - API error with retry. - No tickets yet.

### 5.2 Ticket inbox

Components: - Page title and create/filter controls. - Search field. -
Filter controls for status, priority, assignee and date. - Sortable
table with ticket number, subject, requester, priority, status, assignee
and updated time. - Pagination controls. - Row click opens ticket
detail. States: - No tickets. - No filter results. - Search in
progress. - API failure. - Permission-restricted queue.

On mobile, use stacked ticket cards rather than forcing a wide table.

### 5.3 Ticket detail --- staff

Layout: - Breadcrumb and ticket number. - Subject and status/priority
controls. - Conversation timeline. - Composer with explicit Public reply
/ Internal note mode. - Right-side details panel for requester,
assignee, category and timestamps. - Activity history.

Internal note mode must have a persistent, unmistakable visual
distinction and confirmation context. Never rely on color alone.
Customer-facing views must not render the internal-note component or its
data.

### 5.4 Ticket detail --- customer

-   Ticket subject and reference.
-   Customer-visible status.
-   Public conversation timeline.
-   Reply composer.
-   Clear confirmation after sending.
-   No staff-only fields or internal notes.

### 5.5 Team management

-   Member list with name, email, role and status.
-   Invite agent action.
-   Invitation state: pending, accepted, expired or revoked.
-   Deactivate action with confirmation dialog.
-   Empty state with invite CTA.

### 5.6 Registration and onboarding

-   Short, focused forms.
-   Inline field validation.
-   Password visibility control.
-   Clear password requirements.
-   Workspace slug availability feedback.
-   Explicit next step after successful registration.
-   Do not ask agent registrants to choose a role; invitation determines
    it.

## 6. Component inventory

-   AppSidebar, MobileNavDrawer, Topbar, WorkspaceBadge.
-   PageHeader, Breadcrumbs, Button, IconButton.
-   TextInput, PasswordInput, Select, Textarea, DateInput.
-   StatusBadge, PriorityBadge, Avatar, UserMenu.
-   DataTable, TicketCard, Pagination, FilterBar.
-   TicketConversation, MessageBubble, InternalNote, ReplyComposer.
-   ConfirmDialog, InviteAgentDialog, Toast, EmptyState.
-   Skeleton, ErrorState, AccessDenied, NotFound.
-   NotificationMenu, KPIStatCard.

Components should be introduced when required by real screens; avoid
speculative component libraries.

## 7. Interaction standards

-   Buttons show pending state and prevent accidental duplicate
    submissions.
-   Forms preserve entered values when validation fails.
-   Destructive actions require confirmation.
-   Toasts communicate successful and failed operations.
-   Inline errors identify the affected field.
-   Focus moves appropriately when dialogs open and close.
-   Escape closes non-destructive dialogs.
-   Keyboard focus remains visible.
-   Tables have clear sorting and pagination states.
-   Polling updates should not reset user scroll or unsaved composer
    content.

## 8. Responsive behavior

### Desktop (\>= 1024 px)

-   Persistent sidebar.
-   Ticket table and two-column ticket detail.
-   Full dashboard layout.

### Tablet (768--1023 px)

-   Collapsible sidebar.
-   Reduced table columns.
-   Ticket detail side panel may become a drawer.

### Mobile (\< 768 px)

-   Drawer or bottom navigation where appropriate.
-   Ticket cards instead of wide tables.
-   Single-column ticket conversation.
-   Full-width forms and buttons where helpful.
-   Composer remains easy to reach without hiding conversation context.

## 9. Accessibility

-   Semantic landmarks and headings.
-   Form labels programmatically associated with inputs.
-   Keyboard-operable menus, dialogs and tables.
-   Visible focus indicators.
-   Accessible status text; never color-only status.
-   Sufficient text and control contrast.
-   Meaningful accessible names for icon-only buttons.
-   Respect reduced-motion preferences.
-   Announce asynchronous submission results where appropriate.

## 10. Content and microcopy

Use direct, plain language: - "Create ticket" - "Assign to" - "Public
reply" - "Internal note --- visible to your team only" - "Waiting for
customer" - "No tickets match these filters"

Avoid ambiguous labels such as "Done" where a precise status is
available.

## 11. Design acceptance criteria

-   All listed P0 screens have defined layouts and states.
-   Admin, agent and customer interfaces are visually distinct where
    permissions differ.
-   Internal-note controls are staff-only and clearly labelled.
-   Mobile customer ticket creation and reply are usable.
-   Keyboard navigation works for major flows.
-   Status and priority remain understandable without color perception.

## 12. Approval

This UI/UX specification is a draft. Final visual tokens and screen
layouts require review before implementation.
