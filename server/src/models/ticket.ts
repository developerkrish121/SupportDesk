import { Schema, model } from "mongoose";

export const priorities = ["Low", "Medium", "High", "Urgent"] as const;
export const statuses = [
  "Open",
  "In Progress",
  "Pending",
  "Resolved",
  "Closed",
] as const;

const slaSchema = new Schema(
  {
    tracked: { type: Boolean, required: true, default: false },
    policyId: { type: Schema.Types.ObjectId, ref: "SlaPolicy", default: null },
    policyVersion: { type: Number, default: null },
    priority: { type: String, enum: priorities, default: null },
    firstResponseTargetMinutes: { type: Number, default: null },
    resolutionTargetMinutes: { type: Number, default: null },
    firstResponseDeadline: { type: Date, default: null },
    resolutionDeadline: { type: Date, default: null },
    firstResponseAt: { type: Date, default: null },
    firstResponseOutcome: {
      type: String,
      enum: ["Pending", "Met", "Breached"],
      default: null,
    },
    resolutionCompletedAt: { type: Date, default: null },
    resolutionOutcome: {
      type: String,
      enum: ["Pending", "Met", "Breached"],
      default: null,
    },
    resolutionPausedAt: { type: Date, default: null },
    totalResolutionPausedMs: { type: Number, default: 0 },
  },
  { _id: false },
);

const ticketSchema = new Schema(
  {
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
    },
    ticketNumber: { type: Number, required: true, min: 1 },
    subject: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 200,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 10_000,
    },
    categoryId: {
      type: Schema.Types.ObjectId,
      ref: "Category",
      required: true,
    },
    priority: { type: String, enum: priorities, default: "Medium" },
    status: { type: String, enum: statuses, default: "Open" },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: "Membership",
      required: true,
    },
    assigneeId: {
      type: Schema.Types.ObjectId,
      ref: "Membership",
      default: null,
    },
    dueDate: { type: Date, default: null },
    sla: {
      type: slaSchema,
      required: true,
      default: () => ({ tracked: false }),
    },
  },
  { timestamps: true },
);

ticketSchema.index({ workspaceId: 1, ticketNumber: 1 }, { unique: true });
ticketSchema.index({ workspaceId: 1, status: 1, updatedAt: -1 });
ticketSchema.index({ workspaceId: 1, assigneeId: 1, status: 1, updatedAt: -1 });
ticketSchema.index({ workspaceId: 1, customerId: 1, updatedAt: -1 });
ticketSchema.index({ workspaceId: 1, createdAt: 1 });
ticketSchema.index({ workspaceId: 1, assigneeId: 1, createdAt: 1 });
ticketSchema.index({ workspaceId: 1, "sla.tracked": 1, createdAt: 1 });
ticketSchema.index({ "sla.tracked": 1, "sla.firstResponseDeadline": 1 });
ticketSchema.index({ "sla.tracked": 1, "sla.resolutionDeadline": 1 });
export const Ticket = model("Ticket", ticketSchema);
