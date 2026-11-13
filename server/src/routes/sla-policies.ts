import { Router } from "express";
import mongoose, { Types } from "mongoose";
import { z } from "zod";
import type { Environment } from "../config/env.js";
import {
  authenticate,
  requireCsrf,
  requireMembership,
} from "../middleware/auth.js";
import { SlaPolicy } from "../models/sla-policy.js";
import { aggregateSla } from "../services/analytics.js";
import { recordAudit } from "../services/audit.js";
import { asyncRoute, HttpError, validate } from "../utils/http.js";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid identifier.");
const target = z.object({
  firstResponseMinutes: z.number().int().min(1).max(525_600),
  resolutionMinutes: z.number().int().min(1).max(525_600),
});
const targets = z.object({
  Low: target,
  Medium: target,
  High: target,
  Urgent: target,
});
const policyInput = z.object({
  name: z.string().trim().min(2).max(100),
  targets,
});

function dto(policy: InstanceType<typeof SlaPolicy>) {
  return {
    id: policy.id,
    policyKey: policy.policyKey,
    name: policy.name,
    version: policy.version,
    isActive: policy.isActive,
    targets: Object.fromEntries(policy.targets),
    createdAt: policy.createdAt,
    updatedAt: policy.updatedAt,
  };
}

export function slaPolicyRouter(environment: Environment) {
  const router = Router({ mergeParams: true });
  router.use(authenticate(environment), requireMembership(["admin"]));

  router.get(
    "/report",
    asyncRoute(async (request, response) => {
      const sla = await aggregateSla({
        workspaceId: new Types.ObjectId(request.params.workspaceId as string),
      });
      response.json({
        report: {
          trackedTickets: sla.trackedTickets,
          firstResponseMet: sla.firstResponse.met,
          firstResponseBreached: sla.firstResponse.breached,
          resolutionMet: sla.resolution.met,
          resolutionBreached: sla.resolution.breached,
          firstResponseCompliancePercentage:
            sla.firstResponse.compliancePercentage,
          resolutionCompliancePercentage: sla.resolution.compliancePercentage,
        },
      });
    }),
  );

  router.get(
    "/",
    asyncRoute(async (request, response) => {
      const policies = await SlaPolicy.find({
        workspaceId: request.params.workspaceId,
      }).sort({
        createdAt: -1,
      });
      response.json({ policies: policies.map(dto) });
    }),
  );
  router.get(
    "/:policyId",
    asyncRoute(async (request, response) => {
      const policyId = validate(objectId, request.params.policyId);
      const policy = await SlaPolicy.findOne({
        _id: policyId,
        workspaceId: request.params.workspaceId,
      });
      if (!policy)
        throw new HttpError(
          404,
          "SLA_POLICY_NOT_FOUND",
          "SLA policy not found.",
        );
      response.json({ policy: dto(policy) });
    }),
  );
  router.post(
    "/",
    requireCsrf(environment),
    asyncRoute(async (request, response) => {
      const data = validate(policyInput, request.body);
      const workspaceId = validate(objectId, request.params.workspaceId);
      if (
        await SlaPolicy.exists({
          workspaceId,
          isActive: true,
        })
      )
        throw new HttpError(
          409,
          "ACTIVE_SLA_POLICY_EXISTS",
          "Deactivate the active policy first.",
        );
      const policy = await SlaPolicy.create({
        workspaceId,
        policyKey: new Types.ObjectId(),
        ...data,
        version: 1,
        isActive: true,
      });
      await recordAudit({
        workspaceId: policy.workspaceId,
        actorId: request.auth!.user._id,
        action: "SLA_POLICY_CREATED",
        targetType: "SlaPolicy",
        targetId: policy._id,
      });
      response.status(201).json({ policy: dto(policy) });
    }),
  );
  router.patch(
    "/:policyId",
    requireCsrf(environment),
    asyncRoute(async (request, response) => {
      const policyId = validate(objectId, request.params.policyId);
      const data = validate(
        z
          .object({
            name: policyInput.shape.name.optional(),
            targets: targets.optional(),
            isActive: z.boolean().optional(),
          })
          .refine(
            (value) => Object.keys(value).length > 0,
            "At least one update is required.",
          ),
        request.body,
      );
      const current = await SlaPolicy.findOne({
        _id: policyId,
        workspaceId: request.params.workspaceId,
      });
      if (!current)
        throw new HttpError(
          404,
          "SLA_POLICY_NOT_FOUND",
          "SLA policy not found.",
        );
      if (data.name !== undefined || data.targets !== undefined) {
        const session = await mongoose.startSession();
        let nextId: Types.ObjectId | undefined;
        try {
          await session.withTransaction(async () => {
            const latest = await SlaPolicy.findOne({
              policyKey: current.policyKey,
            })
              .sort({ version: -1 })
              .session(session)
              .orFail();
            nextId = new Types.ObjectId();
            const nextIsActive = data.isActive ?? current.isActive;
            if (nextIsActive)
              await SlaPolicy.updateMany(
                { workspaceId: current.workspaceId, isActive: true },
                { $set: { isActive: false } },
                { session },
              );
            await SlaPolicy.create(
              [
                {
                  _id: nextId,
                  workspaceId: current.workspaceId,
                  policyKey: current.policyKey,
                  name: data.name ?? current.name,
                  targets: data.targets ?? Object.fromEntries(current.targets),
                  version: latest.version + 1,
                  isActive: nextIsActive,
                },
              ],
              { session },
            );
            await recordAudit(
              {
                workspaceId: current.workspaceId,
                actorId: request.auth!.user._id,
                action: "SLA_POLICY_VERSION_CREATED",
                targetType: "SlaPolicy",
                targetId: nextId!,
              },
              session,
            );
          });
        } finally {
          await session.endSession();
        }
        const next = await SlaPolicy.findById(nextId).orFail();
        response.json({ policy: dto(next) });
        return;
      }
      if (data.isActive) {
        await SlaPolicy.updateMany(
          { workspaceId: current.workspaceId, isActive: true },
          { $set: { isActive: false } },
        );
      }
      current.isActive = data.isActive!;
      await current.save();
      await recordAudit({
        workspaceId: current.workspaceId,
        actorId: request.auth!.user._id,
        action: data.isActive
          ? "SLA_POLICY_ACTIVATED"
          : "SLA_POLICY_DEACTIVATED",
        targetType: "SlaPolicy",
        targetId: current._id,
      });
      response.json({ policy: dto(current) });
    }),
  );
  return router;
}
