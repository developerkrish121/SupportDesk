# Knowledge Base

SupportDesk Knowledge Base data is scoped by `workspaceId` and remains available only to authenticated active workspace members. Knowledge Base categories are separate from ticket categories.

Admins manage categories and may publish, unpublish, archive, or restore articles. Admins and Agents may create drafts; Agents may edit only articles they authored. Customers can browse and search only Published articles in their own workspace.

Article lifecycle is `Draft → Published → Draft` through publish/unpublish, or `Draft/Published → Archived → Draft` through archive/restore. Publishing requires an active category. Deactivating a category does not remove its existing articles, but it prevents new assignment and publication until reactivated.

Content uses a restricted Markdown-style format. Headings, paragraphs, unordered lists, bold text, and HTTP/HTTPS links are rendered as React elements. Raw HTML, event-handler syntax, and JavaScript URLs are rejected; article text is never injected as HTML.

Management APIs are under `/api/v1/workspaces/:workspaceId/knowledge-base/articles` and `/categories`. Customer APIs are under `/public/articles`, `/public/categories`, and `/public/search`. Lists use bounded pagination. MongoDB indexes enforce workspace-scoped category names, category slugs, and article slugs, and provide workspace/status/category ordering plus article text search.

Database integration tests require the guarded `supportdesk_test` database. Run `npm test` from the repository root to exercise Knowledge Base authorization, lifecycle, search, sanitization, and all earlier phases.
