import { Schema, model } from "mongoose";

const emailTokenSchema = new Schema({
  userId: {
    type: Schema.Types.ObjectId,
    ref: "User",
    required: true,
    index: true,
  },
  purpose: {
    type: String,
    enum: ["email_verification", "password_reset"],
    required: true,
  },
  workspaceId: { type: Schema.Types.ObjectId, ref: "Workspace", default: null },
  tokenHash: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
  consumedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
});

export const EmailToken = model("EmailToken", emailTokenSchema);
