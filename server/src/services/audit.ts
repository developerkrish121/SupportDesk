import type { ClientSession, Types } from "mongoose";
import { AuditEvent, type auditActions } from "../models/audit-event.js";

export function recordAudit(
  values: {
    workspaceId: Types.ObjectId;
    actorId: Types.ObjectId;
    action: (typeof auditActions)[number];
    targetType:
      | "Workspace"
      | "Invitation"
      | "SlaPolicy"
      | "Membership"
      | "KbCategory"
      | "Article";
    targetId: Types.ObjectId;
  },
  session?: ClientSession,
) {
  return AuditEvent.create([values], { session }).then(([event]) => event);
}
