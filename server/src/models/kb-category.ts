import { Schema, model } from "mongoose";

const kbCategorySchema = new Schema(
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
    slug: { type: String, required: true, minlength: 2, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 300, default: "" },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
kbCategorySchema.index({ workspaceId: 1, normalizedName: 1 }, { unique: true });
kbCategorySchema.index({ workspaceId: 1, slug: 1 }, { unique: true });
kbCategorySchema.index({ workspaceId: 1, isActive: 1, name: 1 });
export const KbCategory = model("KbCategory", kbCategorySchema);
