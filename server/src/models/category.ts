import { Schema, model } from "mongoose";

const categorySchema = new Schema(
  {
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    normalizedName: { type: String, required: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

categorySchema.index({ workspaceId: 1, normalizedName: 1 }, { unique: true });
categorySchema.index({ workspaceId: 1, isActive: 1, name: 1 });
export const Category = model("Category", categorySchema);
