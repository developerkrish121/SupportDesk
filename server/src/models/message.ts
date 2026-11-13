import { Schema, model } from "mongoose";

export const messageTypes = ["PUBLIC_REPLY", "INTERNAL_NOTE"] as const;

const messageSchema = new Schema(
  {
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
    },
    ticketId: { type: Schema.Types.ObjectId, ref: "Ticket", required: true },
    authorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    authorRole: {
      type: String,
      enum: ["admin", "agent", "customer"],
      required: true,
    },
    type: { type: String, enum: messageTypes, required: true },
    body: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 10_000,
    },
  },
  { timestamps: true },
);
messageSchema.index({ workspaceId: 1, ticketId: 1, createdAt: -1, _id: -1 });
export const Message = model("Message", messageSchema);
