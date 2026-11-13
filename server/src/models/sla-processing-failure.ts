import { Schema, model } from "mongoose";

const schema = new Schema(
  {
    ticketId: {
      type: Schema.Types.ObjectId,
      ref: "Ticket",
      required: true,
      unique: true,
    },
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
    },
    attempts: { type: Number, default: 1 },
    lastError: { type: String, required: true, maxlength: 500 },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
export const SlaProcessingFailure = model("SlaProcessingFailure", schema);
