import { Router, type Request } from "express";
import mongoose, { Types } from "mongoose";
import { z } from "zod";
import type { Environment } from "../config/env.js";
import {
  authenticate,
  requireCsrf,
  requireMembership,
} from "../middleware/auth.js";
import { Category } from "../models/category.js";
import { Membership } from "../models/membership.js";
import { Feedback } from "../models/feedback.js";
import { emitTicket, revokeTicketMembership } from "../realtime.js";
import { TicketActivity } from "../models/ticket-activity.js";
import { TicketCounter } from "../models/ticket-counter.js";
import { priorities, statuses, Ticket } from "../models/ticket.js";
import {
  resolutionTransitionUpdate,
  slaSnapshot,
  slaView,
} from "../services/sla.js";
import { asyncRoute, HttpError, validate } from "../utils/http.js";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid identifier.");
const creationSchema = z.object({
  subject: z.string().trim().min(3).max(200),
  description: z.string().trim().min(10).max(10_000),
  categoryId: objectId,
  customerId: objectId.optional(),
});
const transitionMap: Record<string, readonly string[]> = {
  Open: ["In Progress"],
  "In Progress": ["Pending", "Resolved"],
  Pending: ["In Progress", "Resolved"],
  Resolved: ["Closed", "In Progress"],
  Closed: [],
};

function roleFilter(request: Request) {
  const membership = request.membership!;
  if (membership.role === "agent") return { assigneeId: membership._id };
  if (membership.role === "customer") return { customerId: membership._id };
  return {};
}

type TicketView = {
  id?: string;
  _id?: unknown;
  ticketNumber?: number;
  subject?: string;
  description?: string;
  categoryId?: unknown;
  priority?: string;
  status?: string;
  customerId?: unknown;
  assigneeId?: unknown;
  dueDate?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
  sla?: unknown;
};

function ticketDto(
  ticket: TicketView | null | undefined,
  role?: "admin" | "agent" | "customer",
) {
  if (!ticket) throw new Error("Ticket response could not be created.");
  const result = {
    id: ticket.id ?? ticket._id,
    ticketNumber: ticket.ticketNumber,
    subject: ticket.subject,
    description: ticket.description,
    category: ticket.categoryId,
    priority: ticket.priority,
    status: ticket.status,
    customer: ticket.customerId,
    ...(role !== "customer" && { assignee: ticket.assigneeId }),
    dueDate: ticket.dueDate,
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
  };
  if (role !== "customer")
    return {
      ...result,
      sla: slaView(ticket as InstanceType<typeof Ticket>),
    };
  return result;
}

async function loadAuthorizedTicket(request: Request) {
  const ticket = await Ticket.findOne({
    _id: request.params.ticketId,
    workspaceId: request.params.workspaceId,
    ...roleFilter(request),
  });
  if (!ticket)
    throw new HttpError(404, "TICKET_NOT_FOUND", "Ticket not found.");
  return ticket;
}

export function ticketRouter(environment: Environment) {
  const router = Router({ mergeParams: true });

  router.post(
    "/",
    authenticate(environment),
    requireCsrf(environment),
    requireMembership(["admin", "customer"]),
    asyncRoute(async (request, response) => {
      const data = validate(creationSchema, request.body);
      const workspaceId = validate(objectId, request.params.workspaceId);
      const workspaceObjectId = new Types.ObjectId(workspaceId);
      const membership = request.membership!;
      const category = await Category.findOne({
        _id: data.categoryId,
        workspaceId: request.params.workspaceId,
        isActive: true,
      });
      if (!category)
        throw new HttpError(
          400,
          "CATEGORY_INVALID",
          "Select an active category from this workspace.",
        );
      let customerId = membership._id;
      if (membership.role === "admin") {
        if (!data.customerId)
          throw new HttpError(
            400,
            "CUSTOMER_REQUIRED",
            "An active customer is required.",
          );
        const customer = await Membership.findOne({
          _id: data.customerId,
          workspaceId: request.params.workspaceId,
          role: "customer",
          status: "active",
        });
        if (!customer)
          throw new HttpError(
            400,
            "CUSTOMER_INVALID",
            "The selected customer is invalid.",
          );
        customerId = customer._id;
      }

      const session = await mongoose.startSession();
      const createdId = new Types.ObjectId();
      const createdAt = new Date();
      const sla = await slaSnapshot(workspaceObjectId, "Medium", createdAt);
      try {
        await session.withTransaction(async () => {
          const counter = await TicketCounter.findOneAndUpdate(
            { workspaceId },
            {
              $inc: { nextValue: 1 },
              $setOnInsert: { workspaceId },
            },
            { upsert: true, returnDocument: "after", session },
          );
          const ticketNumber = counter.nextValue;
          await Ticket.create(
            [
              {
                _id: createdId,
                workspaceId: workspaceObjectId,
                ticketNumber,
                subject: data.subject,
                description: data.description,
                categoryId: category._id,
                customerId,
                assigneeId: null,
                priority: "Medium",
                status: "Open",
                dueDate: null,
                sla,
                createdAt,
                updatedAt: createdAt,
              },
            ],
            { session },
          );
          await TicketActivity.create(
            [
              {
                workspaceId: workspaceObjectId,
                ticketId: createdId,
                actorId: request.auth!.user._id,
                type: "created",
                toValue: { status: "Open", priority: "Medium" },
              },
            ],
            { session },
          );
        });
      } finally {
        await session.endSession();
      }
      const ticket = await Ticket.findById(createdId).populate(
        "categoryId",
        "name isActive",
      );
      response.status(201).json({ ticket: ticketDto(ticket, membership.role) });
    }),
  );

  router.get(
    "/",
    authenticate(environment),
    requireMembership(),
    asyncRoute(async (request, response) => {
      const query = validate(
        z.object({
          page: z.coerce.number().int().min(1).default(1),
          limit: z.coerce.number().int().min(1).max(100).default(10),
          status: z.enum(statuses).optional(),
          priority: z.enum(priorities).optional(),
          category: objectId.optional(),
          assignee: objectId.optional(),
          customer: objectId.optional(),
          from: z.coerce.date().optional(),
          to: z.coerce.date().optional(),
          search: z.string().trim().max(100).optional(),
          sort: z
            .enum(["newest", "oldest", "priority-high", "priority-low"])
            .default("newest"),
        }),
        request.query,
      );
      const filter: Record<string, unknown> = {
        workspaceId: new Types.ObjectId(request.params.workspaceId as string),
        ...roleFilter(request),
      };
      if (query.status) filter.status = query.status;
      if (query.priority) filter.priority = query.priority;
      if (query.category)
        filter.categoryId = new Types.ObjectId(query.category);
      if (request.membership!.role === "admin" && query.assignee)
        filter.assigneeId = new Types.ObjectId(query.assignee);
      if (request.membership!.role === "admin" && query.customer)
        filter.customerId = new Types.ObjectId(query.customer);
      if (query.from || query.to)
        filter.createdAt = {
          ...(query.from && { $gte: query.from }),
          ...(query.to && { $lte: query.to }),
        };
      if (query.search) {
        const escaped = query.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const conditions: Array<Record<string, unknown>> = [
          { subject: { $regex: escaped, $options: "i" } },
          { description: { $regex: escaped, $options: "i" } },
        ];
        if (/^\d+$/.test(query.search))
          conditions.push({ ticketNumber: Number(query.search) });
        filter.$or = conditions;
      }
      const total = await Ticket.countDocuments(filter);
      const skip = (query.page - 1) * query.limit;
      let ids: Types.ObjectId[];
      if (query.sort.startsWith("priority")) {
        const direction = query.sort === "priority-high" ? -1 : 1;
        ids = (
          await Ticket.aggregate([
            { $match: filter },
            {
              $addFields: {
                priorityRank: { $indexOfArray: [priorities, "$priority"] },
              },
            },
            { $sort: { priorityRank: direction, createdAt: -1, _id: -1 } },
            { $skip: skip },
            { $limit: query.limit },
            { $project: { _id: 1 } },
          ])
        ).map((item) => item._id);
      } else {
        const direction = query.sort === "oldest" ? 1 : -1;
        ids = (
          await Ticket.find(filter)
            .sort({ createdAt: direction, _id: direction })
            .skip(skip)
            .limit(query.limit)
            .select("_id")
            .lean()
        ).map((item) => item._id);
      }
      const documents = await Ticket.find({ _id: { $in: ids } })
        .populate("categoryId", "name isActive")
        .populate({
          path: "customerId",
          select: "userId",
          populate: { path: "userId", select: "name email" },
        })
        .populate({
          path: "assigneeId",
          select: "userId",
          populate: { path: "userId", select: "name email" },
        });
      const byId = new Map(documents.map((ticket) => [ticket.id, ticket]));
      response.json({
        tickets: ids.map((id) =>
          ticketDto(byId.get(id.toString()), request.membership!.role),
        ),
        pagination: {
          page: query.page,
          limit: query.limit,
          total,
          pages: Math.ceil(total / query.limit),
        },
      });
    }),
  );

  router.get(
    "/:ticketId",
    authenticate(environment),
    requireMembership(),
    asyncRoute(async (request, response) => {
      const ticket = await loadAuthorizedTicket(request);
      await ticket.populate("categoryId", "name isActive");
      await ticket.populate({
        path: "customerId",
        select: "userId",
        populate: { path: "userId", select: "name email" },
      });
      await ticket.populate({
        path: "assigneeId",
        select: "userId",
        populate: { path: "userId", select: "name email" },
      });
      const activities = await TicketActivity.find({
        workspaceId: request.params.workspaceId,
        ticketId: ticket._id,
      })
        .sort({ createdAt: 1 })
        .select("type fromValue toValue reason createdAt")
        .lean();
      const feedback = await Feedback.findOne({
        workspaceId: request.params.workspaceId,
        ticketId: ticket._id,
      })
        .select("rating comment createdAt")
        .lean();
      response.json({
        ticket: ticketDto(ticket, request.membership!.role),
        activities,
        feedback,
      });
    }),
  );

  router.patch(
    "/:ticketId/assignment",
    authenticate(environment),
    requireCsrf(environment),
    requireMembership(["admin"]),
    asyncRoute(async (request, response) => {
      const { assigneeId } = validate(
        z.object({ assigneeId: objectId.nullable() }),
        request.body,
      );
      const ticket = await loadAuthorizedTicket(request);
      if (assigneeId) {
        const assignee = await Membership.findOne({
          _id: assigneeId,
          workspaceId: request.params.workspaceId,
          role: "agent",
          status: "active",
        });
        if (!assignee)
          throw new HttpError(
            400,
            "ASSIGNEE_INVALID",
            "The selected agent is invalid.",
          );
      }
      const next = assigneeId ? new Types.ObjectId(assigneeId) : null;
      if (
        (ticket.assigneeId?.toString() ?? null) === (next?.toString() ?? null)
      ) {
        response.json({ ticket: ticketDto(ticket, request.membership!.role) });
        return;
      }
      const previous = ticket.assigneeId;
      const type = !previous ? "assigned" : !next ? "unassigned" : "reassigned";
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const update = await Ticket.updateOne(
            {
              _id: ticket._id,
              workspaceId: ticket.workspaceId,
              assigneeId: previous,
            },
            { assigneeId: next },
            { session },
          );
          if (!update.modifiedCount)
            throw new HttpError(
              409,
              "TICKET_CONFLICT",
              "The ticket changed. Refresh and try again.",
            );
          await TicketActivity.create(
            [
              {
                workspaceId: ticket.workspaceId,
                ticketId: ticket._id,
                actorId: request.auth!.user._id,
                type,
                fromValue: previous,
                toValue: next,
              },
            ],
            { session },
          );
        });
      } finally {
        await session.endSession();
      }
      ticket.assigneeId = next;
      await revokeTicketMembership(ticket.id, previous);
      emitTicket(ticket.workspaceId.toString(), ticket.id, "assignment");
      response.json({ ticket: ticketDto(ticket, request.membership!.role) });
    }),
  );

  router.patch(
    "/:ticketId/priority",
    authenticate(environment),
    requireCsrf(environment),
    requireMembership(["admin", "agent"]),
    asyncRoute(async (request, response) => {
      const { priority } = validate(
        z.object({ priority: z.enum(priorities) }),
        request.body,
      );
      const ticket = await loadAuthorizedTicket(request);
      if (ticket.priority === priority) {
        response.json({ ticket: ticketDto(ticket, request.membership!.role) });
        return;
      }
      const previous = ticket.priority;
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const update = await Ticket.updateOne(
            {
              _id: ticket._id,
              workspaceId: ticket.workspaceId,
              priority: previous,
            },
            { priority },
            { session },
          );
          if (!update.modifiedCount)
            throw new HttpError(
              409,
              "TICKET_CONFLICT",
              "The ticket changed. Refresh and try again.",
            );
          await TicketActivity.create(
            [
              {
                workspaceId: ticket.workspaceId,
                ticketId: ticket._id,
                actorId: request.auth!.user._id,
                type: "priority_changed",
                fromValue: previous,
                toValue: priority,
              },
            ],
            { session },
          );
        });
      } finally {
        await session.endSession();
      }
      ticket.priority = priority;
      emitTicket(ticket.workspaceId.toString(), ticket.id, "priority");
      response.json({ ticket: ticketDto(ticket, request.membership!.role) });
    }),
  );

  router.patch(
    "/:ticketId/status",
    authenticate(environment),
    requireCsrf(environment),
    requireMembership(),
    asyncRoute(async (request, response) => {
      const data = validate(
        z.object({
          status: z.enum(statuses),
          reason: z.string().trim().min(1).max(500).optional(),
        }),
        request.body,
      );
      const ticket = await loadAuthorizedTicket(request);
      const role = request.membership!.role;
      const allowed =
        transitionMap[ticket.status]?.includes(data.status) ?? false;
      const customerReopen =
        role === "customer" &&
        ticket.status === "Resolved" &&
        data.status === "In Progress";
      const adminClose =
        role === "admin" &&
        ticket.status === "Resolved" &&
        data.status === "Closed";
      const staffTransition =
        (role === "admin" || role === "agent") &&
        data.status !== "Closed" &&
        !(ticket.status === "Resolved" && data.status === "In Progress");
      if (!allowed || (!customerReopen && !adminClose && !staffTransition))
        throw new HttpError(
          409,
          "STATUS_TRANSITION_INVALID",
          "This status transition is not permitted.",
        );
      if (data.status === "Pending" && !data.reason)
        throw new HttpError(
          400,
          "PENDING_REASON_REQUIRED",
          "A reason is required when moving to Pending.",
        );
      const previous = ticket.status;
      const transitionedAt = new Date();
      const slaUpdates = resolutionTransitionUpdate(
        ticket,
        data.status,
        transitionedAt,
      );
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const update = await Ticket.updateOne(
            {
              _id: ticket._id,
              workspaceId: ticket.workspaceId,
              status: previous,
            },
            { $set: { status: data.status, ...slaUpdates } },
            { session },
          );
          if (!update.modifiedCount)
            throw new HttpError(
              409,
              "TICKET_CONFLICT",
              "The ticket changed. Refresh and try again.",
            );
          await TicketActivity.create(
            [
              {
                workspaceId: ticket.workspaceId,
                ticketId: ticket._id,
                actorId: request.auth!.user._id,
                type: customerReopen ? "reopened" : "status_changed",
                fromValue: previous,
                toValue: data.status,
                reason: data.status === "Pending" ? data.reason : null,
              },
            ],
            { session },
          );
        });
      } finally {
        await session.endSession();
      }
      ticket.status = data.status;
      emitTicket(ticket.workspaceId.toString(), ticket.id, "status");
      response.json({ ticket: ticketDto(ticket, request.membership!.role) });
    }),
  );

  return router;
}
