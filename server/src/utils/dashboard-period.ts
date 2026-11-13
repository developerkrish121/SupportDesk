import { z } from "zod";
import { HttpError, validate } from "./http.js";

const dayMs = 86_400_000;
const querySchema = z
  .object({
    range: z.enum(["today", "7d", "30d", "90d", "custom"]).default("30d"),
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
  })
  .strict();

function utcMidnight(date: Date) {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

export type DashboardPeriod = {
  preset: "today" | "7d" | "30d" | "90d" | "custom";
  from: Date;
  to: Date;
  bucket: "day" | "week";
  timezone: "UTC";
};

export function dashboardPeriod(
  values: unknown,
  now = new Date(),
): DashboardPeriod {
  const query = validate(querySchema, values);
  let from: Date;
  let to: Date;
  if (query.range === "custom") {
    if (!query.from || !query.to)
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "Custom ranges require from and to timestamps.",
      );
    from = new Date(query.from);
    to = new Date(query.to);
  } else {
    if (query.from || query.to)
      throw new HttpError(
        400,
        "VALIDATION_ERROR",
        "from and to are only supported for custom ranges.",
      );
    const days = { today: 1, "7d": 7, "30d": 30, "90d": 90 }[query.range];
    to = new Date(utcMidnight(now).getTime() + dayMs);
    from = new Date(to.getTime() - days * dayMs);
  }
  if (from >= to)
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "from must be earlier than to.",
    );
  if (to.getTime() - from.getTime() > 366 * dayMs)
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Dashboard ranges cannot exceed 366 days.",
    );
  if (from > now)
    throw new HttpError(
      400,
      "VALIDATION_ERROR",
      "Future-only ranges are not supported.",
    );
  return {
    preset: query.range,
    from,
    to,
    bucket: to.getTime() - from.getTime() <= 90 * dayMs ? "day" : "week",
    timezone: "UTC",
  };
}

export function bucketKeys(period: DashboardPeriod) {
  const keys: string[] = [];
  if (period.bucket === "day") {
    for (
      let value = utcMidnight(period.from).getTime();
      value < period.to.getTime();
      value += dayMs
    )
      keys.push(new Date(value).toISOString().slice(0, 10));
    return keys;
  }
  const start = utcMidnight(period.from);
  const mondayOffset = (start.getUTCDay() + 6) % 7;
  for (
    let value = start.getTime() - mondayOffset * dayMs;
    value < period.to.getTime();
    value += 7 * dayMs
  )
    keys.push(new Date(value).toISOString().slice(0, 10));
  return keys;
}
