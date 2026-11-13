import { Schema, model } from "mongoose";

const ticketCounterSchema = new Schema({
  workspaceId: {
    type: Schema.Types.ObjectId,
    ref: "Workspace",
    required: true,
    unique: true,
  },
  nextValue: { type: Number, required: true, min: 0, default: 0 },
});

export const TicketCounter = model("TicketCounter", ticketCounterSchema);
