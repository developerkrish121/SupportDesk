import { Schema, model } from "mongoose";

const workspaceSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    slug: { type: String, required: true, lowercase: true, trim: true },
    status: { type: String, enum: ["active", "suspended"], default: "active" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    settings: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

workspaceSchema.index({ slug: 1 }, { unique: true });
export const Workspace = model("Workspace", workspaceSchema);
