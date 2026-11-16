import { Router } from "express";
import { MongoServerError } from "mongodb";
import { Types } from "mongoose";
import { z } from "zod";
import type { Environment } from "../config/env.js";
import {
  authenticate,
  requireCsrf,
  requireMembership,
} from "../middleware/auth.js";
import { Feedback } from "../models/feedback.js";
import { Ticket } from "../models/ticket.js";
import { statuses } from "../models/ticket.js";
import { asyncRoute, HttpError, validate } from "../utils/http.js";
import { bucketKeys, dashboardPeriod } from "../utils/dashboard-period.js";

const feedbackSchema = z
  .object({
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().min(1).max(2000).optional(),
  })
  .strict();

function periodQuery(query: Record<string, unknown>) {
  return dashboardPeriod({
    ...(query.range ? { range: query.range } : {}),
    ...(query.from ? { from: query.from } : {}),
    ...(query.to ? { to: query.to } : {}),
  });
}

export function ticketFeedbackRouter(environment: Environment) {
  const router = Router({ mergeParams: true });
  router.post(
    "/",
    authenticate(environment),
    requireCsrf(environment),
    requireMembership(["customer"]),
    asyncRoute(async (request, response) => {
      const data = validate(feedbackSchema, request.body);
      const ticket = await Ticket.findOne({
        _id: request.params.ticketId,
        workspaceId: request.params.workspaceId,
        customerId: request.membership!._id,
      });
      if (!ticket)
        throw new HttpError(404, "TICKET_NOT_FOUND", "Ticket not found.");
      if (ticket.status !== "Resolved")
        throw new HttpError(
          409,
          "FEEDBACK_NOT_ELIGIBLE",
          "Feedback is available only for resolved tickets.",
        );
      try {
        const feedback = await Feedback.create({
          workspaceId: ticket.workspaceId,
          ticketId: ticket._id,
          customerId: request.membership!._id,
          rating: data.rating,
          ...(data.comment ? { comment: data.comment } : {}),
        });
        response.status(201).json({
          feedback: {
            id: feedback.id,
            rating: feedback.rating,
            comment: feedback.comment,
            createdAt: feedback.createdAt,
          },
        });
      } catch (error) {
        if (error instanceof MongoServerError && error.code === 11000)
          throw new HttpError(
            409,
            "FEEDBACK_ALREADY_SUBMITTED",
            "Feedback has already been submitted.",
          );
        throw error;
      }
    }),
  );
  return router;
}

export function feedbackRouter(environment: Environment) {
  const router = Router({ mergeParams: true });
  router.use(authenticate(environment), requireMembership(["admin"]));
  router.get(
    "/analytics",
    asyncRoute(async (request, response) => {
      const period = periodQuery(request.query);
      const match = {
        workspaceId: request.membership!.workspaceId,
        createdAt: { $gte: period.from, $lt: period.to },
      };
      const [summary, distribution, trend] = await Promise.all([
        Feedback.aggregate([
          { $match: match },
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              average: { $avg: "$rating" },
              positive: { $sum: { $cond: [{ $gte: ["$rating", 4] }, 1, 0] } },
            },
          },
        ]),
        Feedback.aggregate([
          { $match: match },
          { $group: { _id: "$rating", count: { $sum: 1 } } },
        ]),
        Feedback.aggregate([
          { $match: match },
          {
            $group: {
              _id: {
                $dateTrunc: {
                  date: "$createdAt",
                  unit: period.bucket,
                  timezone: "UTC",
                  ...(period.bucket === "week"
                    ? { startOfWeek: "Monday" }
                    : {}),
                },
              },
              count: { $sum: 1 },
              averageRating: { $avg: "$rating" },
            },
          },
          { $sort: { _id: 1 } },
        ]),
      ]);
      const total = summary[0]?.total ?? 0;
      const counts = new Map(
        distribution.map((item) => [item._id as number, item.count as number]),
      );
      const trends = new Map(
        trend.map((item) => [
          (item._id as Date).toISOString().slice(0, 10),
          item,
        ]),
      );
      response.json({
        period: {
          preset: period.preset,
          from: period.from,
          to: period.to,
          bucket: period.bucket,
          timezone: "UTC",
        },
        summary: {
          totalResponses: total,
          averageRating: summary[0]?.average ?? 0,
          positivePercentage: total ? (summary[0].positive / total) * 100 : 0,
        },
        distribution: [1, 2, 3, 4, 5].map((rating) => ({
          rating,
          count: counts.get(rating) ?? 0,
        })),
        trend: bucketKeys(period).map((bucket) => ({
          bucket,
          count: trends.get(bucket)?.count ?? 0,
          averageRating: trends.get(bucket)?.averageRating ?? 0,
        })),
      });
    }),
  );
  router.get(
    "/",
    asyncRoute(async (request, response) => {
      const period = periodQuery(request.query);
      const query = validate(
        z
          .object({
            page: z.coerce.number().int().min(1).default(1),
            limit: z.coerce.number().int().min(1).max(50).default(10),
            rating: z.coerce.number().int().min(1).max(5).optional(),
            ticketId: z
              .string()
              .regex(/^[a-f\d]{24}$/i)
              .optional(),
            category: z
              .string()
              .regex(/^[a-f\d]{24}$/i)
              .optional(),
            status: z.enum(statuses).optional(),
            search: z.string().trim().max(100).optional(),
          })
          .passthrough(),
        request.query,
      );
      let ticketIds: Types.ObjectId[] | undefined;
      if (query.category || query.status || query.search) {
        const ticketFilter: Record<string, unknown> = {
          workspaceId: request.membership!.workspaceId,
          ...(query.category
            ? { categoryId: new Types.ObjectId(query.category) }
            : {}),
          ...(query.status ? { status: query.status } : {}),
        };
        if (query.search) {
          const escaped = query.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          ticketFilter.$or = [
            { subject: { $regex: escaped, $options: "i" } },
            ...(/^\d+$/.test(query.search)
              ? [{ ticketNumber: Number(query.search) }]
              : []),
          ];
        }
        ticketIds = (await Ticket.find(ticketFilter).select("_id").lean()).map(
          (ticket) => ticket._id,
        );
      }
      const filter = {
        workspaceId: request.membership!.workspaceId,
        createdAt: { $gte: period.from, $lt: period.to },
        ...(query.rating ? { rating: query.rating } : {}),
        ...(query.ticketId
          ? { ticketId: query.ticketId }
          : ticketIds
            ? { ticketId: { $in: ticketIds } }
            : {}),
      };
      const [items, total] = await Promise.all([
        Feedback.find(filter)
          .sort({ createdAt: -1 })
          .skip((query.page - 1) * query.limit)
          .limit(query.limit)
          .populate({
            path: "ticketId",
            select: "ticketNumber subject status categoryId",
            populate: { path: "categoryId", select: "name isActive" },
          })
          .populate({
            path: "customerId",
            populate: { path: "userId", select: "name" },
          })
          .lean(),
        Feedback.countDocuments(filter),
      ]);
      response.json({
        feedback: items.map((item) => ({
          id: item._id,
          ticket: item.ticketId,
          customer: item.customerId,
          rating: item.rating,
          comment: item.comment,
          createdAt: item.createdAt,
        })),
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          pages: Math.ceil(total / query.limit),
        },
      });
    }),
  );
  return router;
}
