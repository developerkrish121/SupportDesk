import { Schema, model } from "mongoose";

export const activityTypes = [
  "created",
  "assigned",
  "reassigned",
  "unassigned",
  "priority_changed",
  "status_changed",
  "reopened",
] as const;

const ticketActivitySchema = new Schema({
  workspaceId: {
    type: Schema.Types.ObjectId,
    ref: "Workspace",
    required: true,
  },
  ticketId: { type: Schema.Types.ObjectId, ref: "Ticket", required: true },
  actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  type: { type: String, enum: activityTypes, required: true },
  fromValue: { type: Schema.Types.Mixed, default: null },
  toValue: { type: Schema.Types.Mixed, default: null },
  reason: { type: String, trim: true, maxlength: 500, default: null },
  createdAt: { type: Date, default: Date.now, immutable: true },
});

ticketActivitySchema.index({ workspaceId: 1, ticketId: 1, createdAt: 1 });
ticketActivitySchema.index({ workspaceId: 1, type: 1, createdAt: 1 });
export const TicketActivity = model("TicketActivity", ticketActivitySchema);
