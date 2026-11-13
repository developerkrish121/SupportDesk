import { z } from "zod";

const environmentSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    MONGODB_URI: z
      .string()
      .min(1, "MONGODB_URI is required")
      .refine(
        (value) =>
          value.startsWith("mongodb://") || value.startsWith("mongodb+srv://"),
        {
          message:
            "MONGODB_URI must use the mongodb:// or mongodb+srv:// protocol",
        },
      ),
    APP_ORIGIN: z.url("APP_ORIGIN must be a valid URL"),
    API_ORIGIN: z.url("API_ORIGIN must be a valid URL"),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(2).default(0),
    COOKIE_SAME_SITE: z.enum(["lax", "none"]).default("lax"),
    COOKIE_DOMAIN: z.string().trim().min(1).optional(),
    SESSION_SECRET: z.string().min(32).optional(),
    SESSION_TTL_HOURS: z.coerce.number().int().positive().default(168),
    EMAIL_PROVIDER_API_KEY: z.string().min(1).optional(),
    EMAIL_FROM: z.email().optional(),
    EMAIL_API_URL: z.url().default("https://api.resend.com/emails"),
    ATTACHMENT_STORAGE_PROVIDER: z.enum(["r2"]).optional(),
    R2_ACCOUNT_ID: z.string().trim().min(1).optional(),
    R2_ACCESS_KEY_ID: z.string().trim().min(1).optional(),
    R2_SECRET_ACCESS_KEY: z.string().trim().min(1).optional(),
    R2_BUCKET_NAME: z.string().trim().min(1).optional(),
  })
  .superRefine((environment, context) => {
    if (environment.NODE_ENV === "production" && !environment.SESSION_SECRET) {
      context.addIssue({
        code: "custom",
        path: ["SESSION_SECRET"],
        message: "SESSION_SECRET is required in production",
      });
    }
    if (
      environment.NODE_ENV === "production" &&
      environment.TRUST_PROXY_HOPS < 1
    ) {
      context.addIssue({
        code: "custom",
        path: ["TRUST_PROXY_HOPS"],
        message: "TRUST_PROXY_HOPS must be at least 1 in production",
      });
    }
    if (environment.ATTACHMENT_STORAGE_PROVIDER === "r2") {
      for (const key of [
        "R2_ACCOUNT_ID",
        "R2_ACCESS_KEY_ID",
        "R2_SECRET_ACCESS_KEY",
        "R2_BUCKET_NAME",
      ] as const)
        if (!environment[key])
          context.addIssue({
            code: "custom",
            path: [key],
            message: `${key} is required for R2 storage`,
          });
    }
    if (
      environment.NODE_ENV === "production" &&
      (!environment.EMAIL_PROVIDER_API_KEY || !environment.EMAIL_FROM)
    ) {
      context.addIssue({
        code: "custom",
        path: ["EMAIL_PROVIDER_API_KEY"],
        message: "Email provider configuration is required in production",
      });
    }
  });

export type Environment = z.infer<typeof environmentSchema>;

export function parseEnvironment(values: NodeJS.ProcessEnv): Environment {
  const result = environmentSchema.safeParse(values);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  return result.data;
}
