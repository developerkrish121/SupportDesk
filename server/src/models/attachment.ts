import { Schema, model } from "mongoose";

const attachmentSchema = new Schema(
  {
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
    },
    ticketId: { type: Schema.Types.ObjectId, ref: "Ticket", required: true },
    messageId: { type: Schema.Types.ObjectId, ref: "Message", required: true },
    uploaderId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    filename: { type: String, required: true, maxlength: 180 },
    storageKey: { type: String, required: true, unique: true, select: false },
    contentType: {
      type: String,
      enum: ["application/pdf", "image/png", "image/jpeg", "text/plain"],
      required: true,
    },
    size: { type: Number, required: true, min: 1, max: 5 * 1024 * 1024 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

attachmentSchema.index({ workspaceId: 1, ticketId: 1, messageId: 1 });
export const Attachment = model("Attachment", attachmentSchema);
