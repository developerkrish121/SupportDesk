import { Schema, model } from "mongoose";
const feedbackSchema = new Schema(
  {
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
      immutable: true,
    },
    ticketId: {
      type: Schema.Types.ObjectId,
      ref: "Ticket",
      required: true,
      immutable: true,
      unique: true,
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: "Membership",
      required: true,
      immutable: true,
    },
    rating: { type: Number, required: true, min: 1, max: 5, immutable: true },
    comment: { type: String, trim: true, maxlength: 2000, immutable: true },
  },
  { timestamps: true },
);
feedbackSchema.index({ workspaceId: 1, createdAt: -1 });
feedbackSchema.index({ workspaceId: 1, customerId: 1, createdAt: -1 });
feedbackSchema.index({ workspaceId: 1, rating: 1, createdAt: -1 });
export const Feedback = model("Feedback", feedbackSchema);
