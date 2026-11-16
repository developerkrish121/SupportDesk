import { Schema, model } from "mongoose";

export const auditActions = [
  "WORKSPACE_CREATED",
  "WORKSPACE_UPDATED",
  "MEMBERSHIP_UPDATED",
  "AGENT_INVITED",
  "INVITATION_ACCEPTED",
  "INVITATION_RESENT",
  "INVITATION_CANCELLED",
  "SLA_POLICY_CREATED",
  "SLA_POLICY_VERSION_CREATED",
  "SLA_POLICY_ACTIVATED",
  "SLA_POLICY_DEACTIVATED",
  "KB_CATEGORY_CREATED",
  "KB_CATEGORY_UPDATED",
  "KB_ARTICLE_PUBLISHED",
  "KB_ARTICLE_UNPUBLISHED",
  "KB_ARTICLE_ARCHIVED",
  "KB_ARTICLE_RESTORED",
] as const;

const auditEventSchema = new Schema({
  workspaceId: {
    type: Schema.Types.ObjectId,
    ref: "Workspace",
    required: true,
    immutable: true,
  },
  actorId: {
    type: Schema.Types.ObjectId,
    ref: "User",
    required: true,
    immutable: true,
  },
  action: {
    type: String,
    enum: auditActions,
    required: true,
    immutable: true,
  },
  targetType: {
    type: String,
    enum: [
      "Workspace",
      "Invitation",
      "SlaPolicy",
      "Membership",
      "KbCategory",
      "Article",
    ],
    required: true,
    immutable: true,
  },
  targetId: {
    type: Schema.Types.ObjectId,
    required: true,
    immutable: true,
  },
  createdAt: { type: Date, default: Date.now, immutable: true },
});
auditEventSchema.index({ workspaceId: 1, createdAt: -1 });
auditEventSchema.index({ workspaceId: 1, action: 1, createdAt: -1 });
export const AuditEvent = model("AuditEvent", auditEventSchema);
