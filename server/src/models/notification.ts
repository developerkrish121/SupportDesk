import { Schema, model } from "mongoose";

const notificationSchema = new Schema({
  workspaceId: {
    type: Schema.Types.ObjectId,
    ref: "Workspace",
    required: true,
  },
  recipientId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  ticketId: { type: Schema.Types.ObjectId, ref: "Ticket", required: true },
  messageId: { type: Schema.Types.ObjectId, ref: "Message", default: null },
  slaEventId: { type: Schema.Types.ObjectId, ref: "SlaEvent", default: null },
  type: {
    type: String,
    enum: [
      "PUBLIC_REPLY",
      "INTERNAL_NOTE",
      "SLA_FIRST_RESPONSE_WARNING",
      "SLA_FIRST_RESPONSE_BREACH",
      "SLA_RESOLUTION_WARNING",
      "SLA_RESOLUTION_BREACH",
    ],
    required: true,
  },
  isRead: { type: Boolean, default: false },
  readAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
});
notificationSchema.index({ recipientId: 1, createdAt: -1 });
notificationSchema.index({ recipientId: 1, isRead: 1 });
notificationSchema.index(
  { recipientId: 1, slaEventId: 1 },
  {
    unique: true,
    partialFilterExpression: { slaEventId: { $type: "objectId" } },
  },
);
export const Notification = model("Notification", notificationSchema);
