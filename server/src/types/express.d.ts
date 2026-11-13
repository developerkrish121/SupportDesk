import type { HydratedDocument, InferSchemaType } from "mongoose";
import type { Membership } from "../models/membership.js";
import type { Session } from "../models/session.js";
import type { User } from "../models/user.js";

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      auth?: {
        user: HydratedDocument<InferSchemaType<typeof User.schema>>;
        session: HydratedDocument<InferSchemaType<typeof Session.schema>>;
      };
      membership?: HydratedDocument<InferSchemaType<typeof Membership.schema>>;
    }
  }
}

export {};
