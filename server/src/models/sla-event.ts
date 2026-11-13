import { Schema, model } from "mongoose";

export const slaMilestones = ["FIRST_RESPONSE", "RESOLUTION"] as const;
export const slaEventKinds = ["WARNING", "BREACH"] as const;

const slaEventSchema = new Schema({
  workspaceId: {
    type: Schema.Types.ObjectId,
    ref: "Workspace",
    required: true,
  },
  ticketId: { type: Schema.Types.ObjectId, ref: "Ticket", required: true },
  milestone: { type: String, enum: slaMilestones, required: true },
  kind: { type: String, enum: slaEventKinds, required: true },
  occurredAt: { type: Date, required: true },
  createdAt: { type: Date, default: Date.now, immutable: true },
});
slaEventSchema.index({ ticketId: 1, milestone: 1, kind: 1 }, { unique: true });
slaEventSchema.index({ workspaceId: 1, createdAt: -1 });
export const SlaEvent = model("SlaEvent", slaEventSchema);
