import { Schema, model } from "mongoose";

export const articleStatuses = ["Draft", "Published", "Archived"] as const;
const articleSchema = new Schema(
  {
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 160,
    },
    slug: { type: String, required: true, minlength: 2, maxlength: 180 },
    summary: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 500,
    },
    content: { type: String, required: true, minlength: 20, maxlength: 50_000 },
    categoryId: {
      type: Schema.Types.ObjectId,
      ref: "KbCategory",
      required: true,
    },
    status: { type: String, enum: articleStatuses, default: "Draft" },
    authorId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    lastEditedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    publishedAt: Date,
  },
  { timestamps: true },
);
articleSchema.index({ workspaceId: 1, slug: 1 }, { unique: true });
articleSchema.index({
  workspaceId: 1,
  status: 1,
  categoryId: 1,
  updatedAt: -1,
});
articleSchema.index({ title: "text", summary: "text", content: "text" });
export const Article = model("Article", articleSchema);
