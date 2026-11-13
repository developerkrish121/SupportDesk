import { Schema, model } from "mongoose";
import { priorities } from "./ticket.js";

const targetSchema = new Schema(
  {
    firstResponseMinutes: {
      type: Number,
      required: true,
      min: 1,
      max: 525_600,
    },
    resolutionMinutes: { type: Number, required: true, min: 1, max: 525_600 },
  },
  { _id: false },
);

const slaPolicySchema = new Schema(
  {
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
    },
    policyKey: { type: Schema.Types.ObjectId, required: true },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    version: { type: Number, required: true, min: 1 },
    isActive: { type: Boolean, default: true },
    targets: {
      type: Map,
      of: targetSchema,
      required: true,
      validate: {
        validator: (targets: Map<string, unknown>) =>
          priorities.every((priority) => targets.has(priority)),
        message: "Targets are required for every priority.",
      },
    },
  },
  { timestamps: true },
);

slaPolicySchema.index(
  { workspaceId: 1, policyKey: 1, version: 1 },
  { unique: true },
);
slaPolicySchema.index(
  { workspaceId: 1, isActive: 1 },
  { unique: true, partialFilterExpression: { isActive: true } },
);
export const SlaPolicy = model("SlaPolicy", slaPolicySchema);
