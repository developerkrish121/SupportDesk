import {
  Router,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import rateLimit from "express-rate-limit";
import mongoose, { Types } from "mongoose";
import multer from "multer";
import { z } from "zod";
import type { Environment } from "../config/env.js";
import {
  authenticate,
  requireCsrf,
  requireMembership,
} from "../middleware/auth.js";
import { Membership } from "../models/membership.js";
import { Attachment } from "../models/attachment.js";
import { Message, messageTypes } from "../models/message.js";
import { Notification } from "../models/notification.js";
import { TicketActivity } from "../models/ticket-activity.js";
import { Ticket } from "../models/ticket.js";
import {
  resolutionTransitionUpdate,
  satisfyFirstResponse,
} from "../services/sla.js";
import { asyncRoute, HttpError, validate } from "../utils/http.js";
import {
  opaqueStorageKey,
  StorageObjectMissingError,
  StorageUnavailableError,
  type AttachmentStorage,
} from "../services/attachment-storage.js";
import { validateUpload } from "../utils/attachment-validation.js";
import { emitMessage, emitNotification, emitTicket } from "../realtime.js";

const multipart = multer({
  storage: multer.memoryStorage(),
  limits: { files: 5, fileSize: 5 * 1024 * 1024, fields: 4 },
});

function attachmentUpload(
  request: Request,
  response: Response,
  next: NextFunction,
) {
  if (!request.is("multipart/form-data")) return next();
  multipart.array("attachments", 5)(request, response, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError)
      return next(
        new HttpError(
          400,
          "INVALID_ATTACHMENT",
          error.code === "LIMIT_FILE_SIZE"
            ? "Each attachment must be 5 MB or smaller."
            : "Invalid attachment upload.",
        ),
      );
    return next(
      new HttpError(400, "INVALID_ATTACHMENT", "Invalid attachment upload."),
    );
  });
}

function attachmentDto(attachment: {
  _id: unknown;
  filename: string;
  contentType: string;
  size: number;
  createdAt: Date;
}) {
  return {
    id: attachment._id,
    filename: attachment.filename,
    contentType: attachment.contentType,
    size: attachment.size,
    createdAt: attachment.createdAt,
  };
}

function ticketScope(request: Request) {
  if (request.membership!.role === "agent")
    return { assigneeId: request.membership!._id };
  if (request.membership!.role === "customer")
    return { customerId: request.membership!._id };
  return {};
}

async function authorizedTicket(request: Request) {
  const ticketId = request.params.ticketId;
  if (typeof ticketId !== "string" || !Types.ObjectId.isValid(ticketId))
    throw new HttpError(400, "VALIDATION_ERROR", "Invalid ticket ID.");
  const ticket = await Ticket.findOne({
    _id: request.params.ticketId,
    workspaceId: request.params.workspaceId,
    ...ticketScope(request),
  });
  if (!ticket)
    throw new HttpError(404, "TICKET_NOT_FOUND", "Ticket not found.");
  return ticket;
}

async function recipients(
  ticket: InstanceType<typeof Ticket>,
  role: string,
  actorId: Types.ObjectId,
  type: "PUBLIC_REPLY" | "INTERNAL_NOTE",
) {
  const admins = (await Membership.find({
    workspaceId: ticket.workspaceId,
    role: "admin",
    status: "active",
  }).distinct("userId")) as Types.ObjectId[];
  const customer = await Membership.findById(ticket.customerId).select(
    "userId status",
  );
  const assignee = ticket.assigneeId
    ? await Membership.findOne({
        _id: ticket.assigneeId,
        status: "active",
      }).select("userId")
    : null;
  let values: Types.ObjectId[] = [];
  if (type === "INTERNAL_NOTE" || role === "customer")
    values = [
      ...admins,
      ...(assignee ? [assignee.userId] : []),
    ] as Types.ObjectId[];
  else if (role === "agent")
    values = [
      ...admins,
      ...(customer?.status === "active" ? [customer.userId] : []),
    ] as Types.ObjectId[];
  else
    values = [
      ...(customer?.status === "active" ? [customer.userId] : []),
      ...(assignee ? [assignee.userId] : []),
    ] as Types.ObjectId[];
  return [
    ...new Map(
      values
        .filter((id) => !id.equals(actorId))
        .map((id) => [id.toString(), id]),
    ).values(),
  ];
}

export function messageRouter(
  environment: Environment,
  storage: AttachmentStorage,
) {
  const router = Router({ mergeParams: true });

  router.get(
    "/attachments/:attachmentId",
    authenticate(environment),
    requireMembership(),
    asyncRoute(async (request, response) => {
      const attachmentId = request.params.attachmentId;
      if (
        typeof attachmentId !== "string" ||
        !Types.ObjectId.isValid(attachmentId)
      )
        throw new HttpError(
          404,
          "ATTACHMENT_NOT_FOUND",
          "Attachment not found.",
        );
      const ticket = await authorizedTicket(request);
      const attachment = await Attachment.findOne({
        _id: attachmentId,
        workspaceId: request.params.workspaceId,
        ticketId: ticket._id,
      }).select("+storageKey");
      if (!attachment)
        throw new HttpError(
          404,
          "ATTACHMENT_NOT_FOUND",
          "Attachment not found.",
        );
      const message = await Message.findOne({
        _id: attachment.messageId,
        workspaceId: ticket.workspaceId,
        ticketId: ticket._id,
        ...(request.membership!.role === "customer"
          ? { type: "PUBLIC_REPLY" }
          : {}),
      }).select("_id");
      if (!message)
        throw new HttpError(
          404,
          "ATTACHMENT_NOT_FOUND",
          "Attachment not found.",
        );
      let body;
      try {
        body = await storage.get(attachment.storageKey);
      } catch (error) {
        if (error instanceof StorageObjectMissingError)
          throw new HttpError(
            404,
            "ATTACHMENT_NOT_FOUND",
            "Attachment not found.",
          );
        if (error instanceof StorageUnavailableError)
          throw new HttpError(
            503,
            "STORAGE_UNAVAILABLE",
            "Attachment storage is unavailable.",
          );
        throw error;
      }
      response.set({
        "Content-Type": attachment.contentType,
        "Content-Length": String(attachment.size),
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(attachment.filename)}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      });
      body.on("error", (error) => {
        if (!response.destroyed) response.destroy(error);
      });
      response.on("close", () => {
        if (!body.destroyed) body.destroy();
      });
      body.pipe(response);
    }),
  );

  router.get(
    "/",
    authenticate(environment),
    requireMembership(),
    asyncRoute(async (request, response) => {
      await authorizedTicket(request);
      const query = validate(
        z.object({
          limit: z.coerce.number().int().min(1).max(50).default(20),
          before: z.string().datetime().optional(),
        }),
        request.query,
      );
      const filter: Record<string, unknown> = {
        workspaceId: request.params.workspaceId,
        ticketId: request.params.ticketId,
        ...(request.membership!.role === "customer"
          ? { type: "PUBLIC_REPLY" }
          : {}),
      };
      if (query.before) filter.createdAt = { $lt: new Date(query.before) };
      const documents = await Message.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .limit(query.limit + 1)
        .populate("authorId", "name")
        .lean();
      const hasMore = documents.length > query.limit;
      const page = documents.slice(0, query.limit).reverse();
      const attachments = await Attachment.find({
        workspaceId: request.params.workspaceId,
        ticketId: request.params.ticketId,
        messageId: { $in: page.map((message) => message._id) },
      }).lean();
      const byMessage = new Map<string, typeof attachments>();
      for (const attachment of attachments) {
        const key = attachment.messageId.toString();
        byMessage.set(key, [...(byMessage.get(key) ?? []), attachment]);
      }
      response.json({
        messages: page.map((message) => ({
          id: message._id,
          author: message.authorId,
          authorRole: message.authorRole,
          type: message.type,
          body: message.body,
          createdAt: message.createdAt,
          attachments: (byMessage.get(message._id.toString()) ?? []).map(
            attachmentDto,
          ),
        })),
        hasMore,
        nextCursor: hasMore ? page[0]?.createdAt.toISOString() : null,
      });
    }),
  );

  router.post(
    "/",
    rateLimit({
      windowMs: 15 * 60_000,
      limit: 30,
      standardHeaders: true,
      legacyHeaders: false,
      skip: () => environment.NODE_ENV === "test",
    }),
    authenticate(environment),
    requireCsrf(environment),
    requireMembership(),
    attachmentUpload,
    asyncRoute(async (request, response) => {
      const data = validate(
        z
          .object({
            type: z.enum(messageTypes),
            body: z.string().trim().min(1).max(10_000),
          })
          .strict(),
        request.body,
      );
      const ticket = await authorizedTicket(request);
      const role = request.membership!.role;
      if (data.type === "INTERNAL_NOTE" && role === "customer")
        throw new HttpError(
          403,
          "FORBIDDEN",
          "Customers cannot create internal notes.",
        );
      if (ticket.status === "Closed")
        throw new HttpError(
          409,
          "TICKET_CLOSED",
          "Closed tickets cannot receive messages.",
        );
      const reopens =
        role === "customer" &&
        data.type === "PUBLIC_REPLY" &&
        ticket.status === "Resolved";
      if (
        ticket.status === "Resolved" &&
        !reopens &&
        data.type === "PUBLIC_REPLY"
      )
        throw new HttpError(
          409,
          "TICKET_RESOLVED",
          "Reopen the ticket before sending a staff reply.",
        );
      const recipientIds = await recipients(
        ticket,
        role,
        request.auth!.user._id,
        data.type,
      );
      const messageId = new Types.ObjectId();
      const createdAt = new Date();
      const files = (request.files ?? []) as Express.Multer.File[];
      const validatedFiles = files.map(validateUpload);
      const uploaded: Array<{
        key: string;
        file: ReturnType<typeof validateUpload>;
      }> = [];
      try {
        for (const file of validatedFiles) {
          const key = opaqueStorageKey();
          await storage.put(key, file.buffer, file.contentType);
          uploaded.push({ key, file });
        }
      } catch (error) {
        await Promise.allSettled(
          uploaded.map(({ key }) => storage.delete(key)),
        );
        if (error instanceof StorageUnavailableError)
          throw new HttpError(
            503,
            "STORAGE_UNAVAILABLE",
            "Attachment storage is unavailable.",
          );
        throw new HttpError(
          503,
          "STORAGE_UNAVAILABLE",
          "Attachments could not be stored.",
        );
      }
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          if (reopens) {
            const slaUpdates = resolutionTransitionUpdate(
              ticket,
              "In Progress",
              createdAt,
            );
            const update = await Ticket.updateOne(
              {
                _id: ticket._id,
                workspaceId: ticket.workspaceId,
                status: "Resolved",
              },
              { $set: { status: "In Progress", ...slaUpdates } },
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
                  type: "reopened",
                  fromValue: "Resolved",
                  toValue: "In Progress",
                },
              ],
              { session },
            );
          }
          await Message.create(
            [
              {
                _id: messageId,
                workspaceId: ticket.workspaceId,
                ticketId: ticket._id,
                authorId: request.auth!.user._id,
                authorRole: role,
                type: data.type,
                body: data.body,
                createdAt,
              },
            ],
            { session },
          );
          if (uploaded.length)
            await Attachment.insertMany(
              uploaded.map(({ key, file }) => ({
                workspaceId: ticket.workspaceId,
                ticketId: ticket._id,
                messageId,
                uploaderId: request.auth!.user._id,
                filename: file.filename,
                storageKey: key,
                contentType: file.contentType,
                size: file.size,
                createdAt,
              })),
              { session },
            );
          if (recipientIds.length)
            await Notification.insertMany(
              recipientIds.map((recipientId) => ({
                workspaceId: ticket.workspaceId,
                recipientId,
                ticketId: ticket._id,
                messageId,
                type: data.type,
              })),
              { session },
            );
          if (
            data.type === "PUBLIC_REPLY" &&
            (role === "admin" || role === "agent")
          )
            await satisfyFirstResponse(ticket._id, createdAt, session);
        });
      } catch (error) {
        const cleanup = await Promise.allSettled(
          uploaded.map(({ key }) => storage.delete(key)),
        );
        if (cleanup.some((result) => result.status === "rejected"))
          console.error(
            JSON.stringify({
              level: "error",
              event: "attachment_cleanup_failed",
              requestId: request.requestId,
              messageId: messageId.toString(),
            }),
          );
        throw error;
      } finally {
        await session.endSession();
      }
      const message = await Message.findById(messageId)
        .populate("authorId", "name")
        .lean();
      const createdAttachments = await Attachment.find({ messageId }).lean();
      const messageDto = {
        id: message!._id,
        author: message!.authorId,
        authorRole: message!.authorRole,
        type: message!.type,
        body: message!.body,
        createdAt: message!.createdAt,
        attachments: createdAttachments.map(attachmentDto),
      };
      emitMessage(ticket.id, data.type === "INTERNAL_NOTE", messageDto);
      emitNotification(recipientIds.map(String));
      if (reopens)
        emitTicket(ticket.workspaceId.toString(), ticket.id, "status");
      response.status(201).json({
        message: messageDto,
        ticket: {
          id: ticket.id,
          status: reopens ? "In Progress" : ticket.status,
        },
      });
    }),
  );
  return router;
}
