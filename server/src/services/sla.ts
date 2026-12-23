import { Types, type ClientSession } from "mongoose";
import { Membership } from "../models/membership.js";
import { Notification } from "../models/notification.js";
import {
  SlaEvent,
  type slaEventKinds,
  type slaMilestones,
} from "../models/sla-event.js";
import { SlaPolicy } from "../models/sla-policy.js";
import { SlaProcessingFailure } from "../models/sla-processing-failure.js";
import { priorities, Ticket } from "../models/ticket.js";

const minute = 60_000;

export function safeSlaErrorName(error: unknown): string {
  const name = error instanceof Error ? error.name : "UnknownError";
  return /^(?:Error|[A-Za-z][A-Za-z0-9]*Error)$/.test(name)
    ? name
    : "SlaEvaluationError";
}

export async function slaSnapshot(
  workspaceId: Types.ObjectId,
  priority: (typeof priorities)[number],
  now = new Date(),
) {
  const policy = await SlaPolicy.findOne({ workspaceId, isActive: true });
  if (!policy) return { tracked: false };
  const target = policy.targets.get(priority);
  if (!target) throw new Error(`Active SLA policy has no ${priority} target.`);
  return {
    tracked: true,
    policyId: policy._id,
    policyVersion: policy.version,
    priority,
    firstResponseTargetMinutes: target.firstResponseMinutes,
    resolutionTargetMinutes: target.resolutionMinutes,
    firstResponseDeadline: new Date(
      now.getTime() + target.firstResponseMinutes * minute,
    ),
    resolutionDeadline: new Date(
      now.getTime() + target.resolutionMinutes * minute,
    ),
    firstResponseOutcome: "Pending" as const,
    resolutionOutcome: "Pending" as const,
    totalResolutionPausedMs: 0,
  };
}

export function slaView(ticket: InstanceType<typeof Ticket>, now = new Date()) {
  if (!ticket.sla.tracked) return { classification: "Not tracked" as const };
  const firstComplete = Boolean(ticket.sla.firstResponseAt);
  const resolutionPaused = Boolean(ticket.sla.resolutionPausedAt);
  const resolutionComplete = Boolean(ticket.sla.resolutionCompletedAt);
  const firstWarningAt =
    ticket.createdAt.getTime() +
    ticket.sla.firstResponseTargetMinutes! * minute * 0.75;
  const resolutionWarningAt =
    ticket.createdAt.getTime() +
    ticket.sla.resolutionTargetMinutes! * minute * 0.75 +
    ticket.sla.totalResolutionPausedMs;
  return {
    classification: "Tracked" as const,
    policyId: ticket.sla.policyId,
    policyVersion: ticket.sla.policyVersion,
    priority: ticket.sla.priority,
    firstResponse: {
      targetMinutes: ticket.sla.firstResponseTargetMinutes,
      deadline: ticket.sla.firstResponseDeadline,
      completedAt: ticket.sla.firstResponseAt,
      status: firstComplete
        ? ticket.sla.firstResponseOutcome
        : now > ticket.sla.firstResponseDeadline!
          ? "Breached"
          : "Pending",
      warning: !firstComplete && now.getTime() >= firstWarningAt,
      remainingMs: firstComplete
        ? 0
        : Math.max(
            0,
            ticket.sla.firstResponseDeadline!.getTime() - now.getTime(),
          ),
    },
    resolution: {
      targetMinutes: ticket.sla.resolutionTargetMinutes,
      deadline: ticket.sla.resolutionDeadline,
      completedAt: ticket.sla.resolutionCompletedAt,
      pausedAt: ticket.sla.resolutionPausedAt,
      status: resolutionComplete
        ? ticket.sla.resolutionOutcome
        : resolutionPaused
          ? "Paused"
          : now > ticket.sla.resolutionDeadline!
            ? "Breached"
            : "Pending",
      warning:
        !resolutionComplete &&
        (resolutionPaused
          ? ticket.sla.resolutionPausedAt!.getTime()
          : now.getTime()) >= resolutionWarningAt,
      remainingMs: resolutionComplete
        ? 0
        : Math.max(
            0,
            ticket.sla.resolutionDeadline!.getTime() -
              (resolutionPaused
                ? ticket.sla.resolutionPausedAt!.getTime()
                : now.getTime()),
          ),
    },
  };
}

export async function satisfyFirstResponse(
  ticketId: Types.ObjectId,
  at: Date,
  session: ClientSession,
) {
  const ticket = await Ticket.findOne({
    _id: ticketId,
    "sla.tracked": true,
    "sla.firstResponseAt": null,
  }).session(session);
  if (!ticket) return;
  await Ticket.updateOne(
    { _id: ticketId, "sla.firstResponseAt": null },
    {
      $set: {
        "sla.firstResponseAt": at,
        "sla.firstResponseOutcome":
          at <= ticket.sla.firstResponseDeadline! ? "Met" : "Breached",
      },
    },
    { session },
  );
}

export function resolutionTransitionUpdate(
  ticket: InstanceType<typeof Ticket>,
  nextStatus: string,
  at: Date,
) {
  if (!ticket.sla.tracked) return {};
  if (nextStatus === "Resolved" && !ticket.sla.resolutionPausedAt) {
    const breached =
      ticket.sla.resolutionOutcome === "Breached" ||
      at > ticket.sla.resolutionDeadline!;
    return {
      "sla.resolutionPausedAt": at,
      "sla.resolutionCompletedAt": at,
      "sla.resolutionOutcome": breached ? "Breached" : "Met",
    };
  }
  if (
    ticket.status === "Resolved" &&
    nextStatus === "In Progress" &&
    ticket.sla.resolutionPausedAt
  ) {
    const pausedMs = at.getTime() - ticket.sla.resolutionPausedAt.getTime();
    return {
      "sla.resolutionPausedAt": null,
      "sla.resolutionCompletedAt": null,
      "sla.resolutionDeadline": new Date(
        ticket.sla.resolutionDeadline!.getTime() + pausedMs,
      ),
      "sla.totalResolutionPausedMs":
        ticket.sla.totalResolutionPausedMs + pausedMs,
      "sla.resolutionOutcome":
        ticket.sla.resolutionOutcome === "Breached" ? "Breached" : "Pending",
    };
  }
  return {};
}

type Milestone = (typeof slaMilestones)[number];
type Kind = (typeof slaEventKinds)[number];

async function emitEvent(
  ticket: InstanceType<typeof Ticket>,
  milestone: Milestone,
  kind: Kind,
  now: Date,
) {
  let event: InstanceType<typeof SlaEvent>;
  try {
    event = await SlaEvent.create({
      workspaceId: ticket.workspaceId,
      ticketId: ticket._id,
      milestone,
      kind,
      occurredAt: now,
    });
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
    event = await SlaEvent.findOne({
      ticketId: ticket._id,
      milestone,
      kind,
    }).orFail();
  }
  const recipientFilter: Record<string, unknown> = {
    workspaceId: ticket.workspaceId,
    status: "active",
    $or: [
      { role: "admin" },
      ...(ticket.assigneeId ? [{ _id: ticket.assigneeId, role: "agent" }] : []),
    ],
  };
  const recipients = (await Membership.find(recipientFilter).distinct(
    "userId",
  )) as Types.ObjectId[];
  const type = `SLA_${milestone}_${kind}`;
  if (recipients.length)
    await Notification.insertMany(
      recipients.map((recipientId) => ({
        workspaceId: ticket.workspaceId,
        recipientId,
        ticketId: ticket._id,
        slaEventId: event._id,
        type,
      })),
      { ordered: false },
    ).catch((error: unknown) => {
      if ((error as { code?: number }).code !== 11000) throw error;
    });
}

export async function evaluateSlaEvents(now = new Date()) {
  const tickets = await Ticket.find({ "sla.tracked": true });
  let processed = 0;
  for (const ticket of tickets) {
    try {
      const created = ticket.createdAt.getTime();
      if (!ticket.sla.firstResponseAt) {
        const warning =
          created + ticket.sla.firstResponseTargetMinutes! * minute * 0.75;
        if (now.getTime() >= warning)
          await emitEvent(ticket, "FIRST_RESPONSE", "WARNING", now);
        if (now >= ticket.sla.firstResponseDeadline!) {
          await emitEvent(ticket, "FIRST_RESPONSE", "BREACH", now);
          await Ticket.updateOne(
            { _id: ticket._id, "sla.firstResponseAt": null },
            { $set: { "sla.firstResponseOutcome": "Breached" } },
          );
        }
      }
      if (!ticket.sla.resolutionPausedAt && !ticket.sla.resolutionCompletedAt) {
        const warning =
          created +
          ticket.sla.resolutionTargetMinutes! * minute * 0.75 +
          ticket.sla.totalResolutionPausedMs;
        if (now.getTime() >= warning)
          await emitEvent(ticket, "RESOLUTION", "WARNING", now);
        if (now >= ticket.sla.resolutionDeadline!) {
          await emitEvent(ticket, "RESOLUTION", "BREACH", now);
          await Ticket.updateOne(
            { _id: ticket._id },
            { $set: { "sla.resolutionOutcome": "Breached" } },
          );
        }
      }
      await SlaProcessingFailure.updateOne(
        { ticketId: ticket._id },
        { $set: { resolvedAt: now } },
      );
      processed += 1;
    } catch (error) {
      await SlaProcessingFailure.updateOne(
        { ticketId: ticket._id },
        {
          $set: {
            workspaceId: ticket.workspaceId,
            lastError: safeSlaErrorName(error),
            resolvedAt: null,
          },
          $inc: { attempts: 1 },
        },
        { upsert: true },
      );
    }
  }
  return { processed };
}
