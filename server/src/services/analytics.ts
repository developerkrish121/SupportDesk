import { Types } from "mongoose";
import { Feedback } from "../models/feedback.js";
import { TicketActivity } from "../models/ticket-activity.js";
import { Ticket } from "../models/ticket.js";
import { bucketKeys, type DashboardPeriod } from "../utils/dashboard-period.js";

type Scope = { workspaceId: Types.ObjectId; assigneeId?: Types.ObjectId };
type Count = { _id: string; count: number };
type TrendCount = { _id: Date; count: number };

const actionable = ["Open", "In Progress", "Pending"] as const;

function dateTrunc(period: DashboardPeriod, field = "$createdAt") {
  return {
    $dateTrunc: {
      date: field,
      unit: period.bucket,
      timezone: "UTC",
      ...(period.bucket === "week" ? { startOfWeek: "monday" } : {}),
    },
  };
}

function fillTrend(period: DashboardPeriod, values: TrendCount[]) {
  const counts = new Map(
    values.map((value) => [value._id.toISOString().slice(0, 10), value.count]),
  );
  return bucketKeys(period).map((bucket) => ({
    bucket,
    count: counts.get(bucket) ?? 0,
  }));
}

export async function aggregateSla(
  scope: Scope,
  created?: { from: Date; to: Date },
) {
  const match: Record<string, unknown> = { workspaceId: scope.workspaceId };
  if (scope.assigneeId) match.assigneeId = scope.assigneeId;
  if (created) match.createdAt = { $gte: created.from, $lt: created.to };
  const now = new Date();
  const [result] = await Ticket.aggregate<{
    trackedTickets: number;
    untrackedTickets: number;
    firstMet: number;
    firstBreached: number;
    resolutionMet: number;
    resolutionBreached: number;
  }>([
    { $match: match },
    {
      $group: {
        _id: null,
        trackedTickets: { $sum: { $cond: ["$sla.tracked", 1, 0] } },
        untrackedTickets: { $sum: { $cond: ["$sla.tracked", 0, 1] } },
        firstMet: {
          $sum: {
            $cond: [
              {
                $and: [
                  "$sla.tracked",
                  { $eq: ["$sla.firstResponseOutcome", "Met"] },
                ],
              },
              1,
              0,
            ],
          },
        },
        firstBreached: {
          $sum: {
            $cond: [
              {
                $and: [
                  "$sla.tracked",
                  {
                    $or: [
                      { $eq: ["$sla.firstResponseOutcome", "Breached"] },
                      {
                        $and: [
                          { $eq: ["$sla.firstResponseAt", null] },
                          { $lte: ["$sla.firstResponseDeadline", now] },
                        ],
                      },
                    ],
                  },
                ],
              },
              1,
              0,
            ],
          },
        },
        resolutionMet: {
          $sum: {
            $cond: [
              {
                $and: [
                  "$sla.tracked",
                  { $ne: ["$sla.resolutionCompletedAt", null] },
                  { $eq: ["$sla.resolutionOutcome", "Met"] },
                ],
              },
              1,
              0,
            ],
          },
        },
        resolutionBreached: {
          $sum: {
            $cond: [
              {
                $and: [
                  "$sla.tracked",
                  {
                    $or: [
                      { $eq: ["$sla.resolutionOutcome", "Breached"] },
                      {
                        $and: [
                          { $eq: ["$sla.resolutionCompletedAt", null] },
                          { $eq: ["$sla.resolutionPausedAt", null] },
                          { $lte: ["$sla.resolutionDeadline", now] },
                        ],
                      },
                    ],
                  },
                ],
              },
              1,
              0,
            ],
          },
        },
      },
    },
  ]);
  const values = result ?? {
    trackedTickets: 0,
    untrackedTickets: 0,
    firstMet: 0,
    firstBreached: 0,
    resolutionMet: 0,
    resolutionBreached: 0,
  };
  const percentage = (met: number, breached: number) =>
    met + breached === 0 ? null : (met / (met + breached)) * 100;
  return {
    trackedTickets: values.trackedTickets,
    untrackedTickets: values.untrackedTickets,
    firstResponse: {
      met: values.firstMet,
      breached: values.firstBreached,
      pending: values.trackedTickets - values.firstMet - values.firstBreached,
      compliancePercentage: percentage(values.firstMet, values.firstBreached),
    },
    resolution: {
      met: values.resolutionMet,
      breached: values.resolutionBreached,
      pending:
        values.trackedTickets -
        values.resolutionMet -
        values.resolutionBreached,
      compliancePercentage: percentage(
        values.resolutionMet,
        values.resolutionBreached,
      ),
    },
  };
}

export async function dashboardData(
  scope: Scope,
  period: DashboardPeriod,
  role: "admin" | "agent",
) {
  const currentMatch: Record<string, unknown> = {
    workspaceId: scope.workspaceId,
    ...(scope.assigneeId ? { assigneeId: scope.assigneeId } : {}),
  };
  const cohortMatch = {
    ...currentMatch,
    createdAt: { $gte: period.from, $lt: period.to },
  };
  const [facets] = await Ticket.aggregate<{
    total: Array<{ count: number }>;
    status: Count[];
    priority: Count[];
    category: Array<{
      _id: Types.ObjectId | null;
      count: number;
      name: string;
      active: boolean | null;
    }>;
    created: TrendCount[];
  }>([
    { $match: cohortMatch },
    {
      $facet: {
        total: [{ $count: "count" }],
        status: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
        priority: [{ $group: { _id: "$priority", count: { $sum: 1 } } }],
        category:
          role === "admin"
            ? [
                { $group: { _id: "$categoryId", count: { $sum: 1 } } },
                {
                  $lookup: {
                    from: "categories",
                    localField: "_id",
                    foreignField: "_id",
                    as: "category",
                  },
                },
                {
                  $unwind: {
                    path: "$category",
                    preserveNullAndEmptyArrays: true,
                  },
                },
                {
                  $project: {
                    count: 1,
                    name: { $ifNull: ["$category.name", "Unknown category"] },
                    active: { $ifNull: ["$category.isActive", null] },
                  },
                },
                { $sort: { count: -1, name: 1 } },
              ]
            : [{ $match: { _id: { $exists: false } } }],
        created: [
          { $group: { _id: dateTrunc(period), count: { $sum: 1 } } },
          { $sort: { _id: 1 } },
        ],
      },
    },
  ]);
  const categoryValues = facets?.category ?? [];
  const topCategories = categoryValues.slice(0, 10).map((item) => ({
    categoryId: item._id?.toString() ?? null,
    name: item.name,
    active: item.active,
    count: item.count,
  }));
  const remaining = categoryValues
    .slice(10)
    .reduce((sum, item) => sum + item.count, 0);
  if (remaining)
    topCategories.push({
      categoryId: null,
      name: "Other",
      active: null,
      count: remaining,
    });

  const activityMatch: Record<string, unknown> = {
    workspaceId: scope.workspaceId,
    createdAt: { $gte: period.from, $lt: period.to },
  };
  if (role === "admin") {
    activityMatch.type = "status_changed";
    activityMatch.toValue = "Resolved";
  } else {
    activityMatch.type = { $in: ["assigned", "reassigned"] };
    activityMatch.toValue = scope.assigneeId;
  }
  const [
    activityTrend,
    currentTotal,
    actionableTotal,
    sla,
    recent,
    performance,
    csat,
  ] = await Promise.all([
    TicketActivity.aggregate<TrendCount>([
      { $match: activityMatch },
      { $group: { _id: dateTrunc(period), count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    Ticket.countDocuments(currentMatch),
    Ticket.countDocuments({ ...currentMatch, status: { $in: actionable } }),
    aggregateSla(scope, { from: period.from, to: period.to }),
    Ticket.find(currentMatch)
      .sort({ updatedAt: -1, _id: -1 })
      .limit(10)
      .select("ticketNumber subject status priority updatedAt")
      .lean(),
    role === "admin"
      ? Ticket.aggregate<{
          averageFirstResponseMs: number | null;
          averageResolutionMs: number | null;
          completedFirstResponses: number;
          completedResolutions: number;
        }>([
          { $match: cohortMatch },
          {
            $group: {
              _id: null,
              averageFirstResponseMs: {
                $avg: {
                  $cond: [
                    { $ne: ["$sla.firstResponseAt", null] },
                    { $subtract: ["$sla.firstResponseAt", "$createdAt"] },
                    "$$REMOVE",
                  ],
                },
              },
              averageResolutionMs: {
                $avg: {
                  $cond: [
                    { $ne: ["$sla.resolutionCompletedAt", null] },
                    { $subtract: ["$sla.resolutionCompletedAt", "$createdAt"] },
                    "$$REMOVE",
                  ],
                },
              },
              completedFirstResponses: {
                $sum: {
                  $cond: [{ $ne: ["$sla.firstResponseAt", null] }, 1, 0],
                },
              },
              completedResolutions: {
                $sum: {
                  $cond: [{ $ne: ["$sla.resolutionCompletedAt", null] }, 1, 0],
                },
              },
            },
          },
        ])
      : Promise.resolve([]),
    role === "admin"
      ? Feedback.aggregate<{
          totalResponses: number;
          averageRating: number;
          positiveResponses: number;
        }>([
          {
            $match: {
              workspaceId: scope.workspaceId,
              createdAt: { $gte: period.from, $lt: period.to },
            },
          },
          {
            $group: {
              _id: null,
              totalResponses: { $sum: 1 },
              averageRating: { $avg: "$rating" },
              positiveResponses: {
                $sum: { $cond: [{ $gte: ["$rating", 4] }, 1, 0] },
              },
            },
          },
        ])
      : Promise.resolve([]),
  ]);
  const slaAttention =
    role === "agent"
      ? await Ticket.aggregate<{
          _id: Types.ObjectId;
          ticketNumber: number;
          subject: string;
          status: string;
          priority: string;
          firstNeedsAttention: boolean;
          resolutionNeedsAttention: boolean;
        }>([
          { $match: { ...currentMatch, "sla.tracked": true } },
          {
            $addFields: {
              firstNeedsAttention: {
                $and: [
                  { $eq: ["$sla.firstResponseAt", null] },
                  {
                    $gte: [
                      new Date(),
                      {
                        $add: [
                          "$createdAt",
                          {
                            $multiply: [
                              "$sla.firstResponseTargetMinutes",
                              45_000,
                            ],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
              resolutionNeedsAttention: {
                $or: [
                  { $eq: ["$sla.resolutionOutcome", "Breached"] },
                  {
                    $and: [
                      { $eq: ["$sla.resolutionCompletedAt", null] },
                      { $eq: ["$sla.resolutionPausedAt", null] },
                      {
                        $gte: [
                          new Date(),
                          {
                            $add: [
                              "$createdAt",
                              {
                                $multiply: [
                                  "$sla.resolutionTargetMinutes",
                                  45_000,
                                ],
                              },
                              "$sla.totalResolutionPausedMs",
                            ],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            },
          },
          {
            $match: {
              $or: [
                { firstNeedsAttention: true },
                { resolutionNeedsAttention: true },
              ],
            },
          },
          {
            $sort: {
              "sla.resolutionDeadline": 1,
              "sla.firstResponseDeadline": 1,
            },
          },
          { $limit: 10 },
          {
            $project: {
              ticketNumber: 1,
              subject: 1,
              status: 1,
              priority: 1,
              firstNeedsAttention: 1,
              resolutionNeedsAttention: 1,
            },
          },
        ])
      : undefined;
  const resolved = fillTrend(period, activityTrend);
  const performanceValues = performance[0];
  const csatValues = csat[0];
  return {
    period: {
      preset: period.preset,
      from: period.from,
      to: period.to,
      bucket: period.bucket,
      timezone: period.timezone,
    },
    summary:
      role === "admin"
        ? {
            ticketsCreated: facets?.total[0]?.count ?? 0,
            currentBacklog: actionableTotal,
          }
        : { assignedTotal: currentTotal, actionableTotal },
    distributions: {
      status: (facets?.status ?? []).map((item) => ({
        key: item._id,
        count: item.count,
      })),
      priority: (facets?.priority ?? []).map((item) => ({
        key: item._id,
        count: item.count,
      })),
      ...(role === "admin" ? { category: topCategories } : {}),
    },
    trends: {
      created: fillTrend(period, facets?.created ?? []),
      ...(role === "admin" ? { resolved } : { assignments: resolved }),
    },
    sla,
    ...(role === "admin" && {
      performance: {
        averageFirstResponseMs:
          performanceValues?.averageFirstResponseMs ?? null,
        averageResolutionMs: performanceValues?.averageResolutionMs ?? null,
        completedFirstResponses:
          performanceValues?.completedFirstResponses ?? 0,
        completedResolutions: performanceValues?.completedResolutions ?? 0,
      },
      csat: {
        totalResponses: csatValues?.totalResponses ?? 0,
        averageRating: csatValues?.averageRating ?? null,
        positivePercentage: csatValues?.totalResponses
          ? (csatValues.positiveResponses / csatValues.totalResponses) * 100
          : null,
      },
    }),
    ...(role === "agent" ? { slaAttention } : {}),
    recentTickets: recent.map((ticket) => ({
      id: ticket._id,
      ticketNumber: ticket.ticketNumber,
      subject: ticket.subject,
      status: ticket.status,
      priority: ticket.priority,
      updatedAt: ticket.updatedAt,
    })),
  };
}
