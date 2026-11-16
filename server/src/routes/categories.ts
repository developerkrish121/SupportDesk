import { Router } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import type { Environment } from "../config/env.js";
import {
  authenticate,
  requireCsrf,
  requireMembership,
} from "../middleware/auth.js";
import { Category } from "../models/category.js";
import { Ticket } from "../models/ticket.js";
import { asyncRoute, HttpError, validate } from "../utils/http.js";

const nameSchema = z.string().trim().min(2).max(80);
const normalizeName = (name: string) =>
  name.trim().replace(/\s+/g, " ").toLowerCase();

export function categoryRouter(environment: Environment) {
  const router = Router({ mergeParams: true });

  router.get(
    "/",
    authenticate(environment),
    requireMembership(),
    asyncRoute(async (request, response) => {
      const filter = {
        workspaceId: request.params.workspaceId,
        ...(request.membership!.role === "admin" ? {} : { isActive: true }),
      };
      const categories = await Category.find(filter)
        .sort({ name: 1 })
        .select("name isActive createdAt updatedAt")
        .lean();
      const counts = await Ticket.aggregate<{
        _id: Types.ObjectId;
        count: number;
      }>([
        {
          $match: {
            workspaceId: new Types.ObjectId(
              request.params.workspaceId as string,
            ),
          },
        },
        { $group: { _id: "$categoryId", count: { $sum: 1 } } },
      ]);
      const countByCategory = new Map(
        counts.map((item) => [item._id.toString(), item.count]),
      );
      response.json({
        categories: categories.map((category) => ({
          ...category,
          ticketCount: countByCategory.get(category._id.toString()) ?? 0,
        })),
      });
    }),
  );

  router.post(
    "/",
    authenticate(environment),
    requireCsrf(environment),
    requireMembership(["admin"]),
    asyncRoute(async (request, response) => {
      const { name } = validate(z.object({ name: nameSchema }), request.body);
      const categoryId = new Types.ObjectId();
      const workspaceId = validate(
        z.string().regex(/^[a-f\d]{24}$/i),
        request.params.workspaceId,
      );
      const normalized = name.trim().replace(/\s+/g, " ");
      const normalizedName = normalizeName(name);
      if (await Category.exists({ workspaceId, normalizedName }))
        throw new HttpError(
          409,
          "CATEGORY_NAME_EXISTS",
          "A category with this name already exists.",
        );
      try {
        await Category.create({
          _id: categoryId,
          workspaceId,
          name: normalized,
          normalizedName,
        });
      } catch (error) {
        if ((error as { code?: number }).code === 11000)
          throw new HttpError(
            409,
            "CATEGORY_NAME_EXISTS",
            "A category with this name already exists.",
          );
        throw error;
      }
      response.status(201).json({
        category: {
          id: categoryId,
          name: normalized,
          isActive: true,
        },
      });
    }),
  );

  router.patch(
    "/:categoryId",
    authenticate(environment),
    requireCsrf(environment),
    requireMembership(["admin"]),
    asyncRoute(async (request, response) => {
      const data = validate(
        z
          .object({
            name: nameSchema.optional(),
            isActive: z.boolean().optional(),
          })
          .refine(
            (value) => value.name !== undefined || value.isActive !== undefined,
            "At least one update is required.",
          ),
        request.body,
      );
      const updates: {
        name?: string;
        normalizedName?: string;
        isActive?: boolean;
      } = {};
      if (data.name !== undefined) {
        updates.name = data.name.trim().replace(/\s+/g, " ");
        updates.normalizedName = normalizeName(data.name);
        const duplicate = await Category.exists({
          _id: { $ne: request.params.categoryId },
          workspaceId: request.params.workspaceId,
          normalizedName: updates.normalizedName,
        });
        if (duplicate)
          throw new HttpError(
            409,
            "CATEGORY_NAME_EXISTS",
            "A category with this name already exists.",
          );
      }
      if (data.isActive !== undefined) updates.isActive = data.isActive;
      let category;
      try {
        category = await Category.findOneAndUpdate(
          {
            _id: request.params.categoryId,
            workspaceId: request.params.workspaceId,
          },
          updates,
          { returnDocument: "after" },
        );
      } catch (error) {
        if ((error as { code?: number }).code === 11000)
          throw new HttpError(
            409,
            "CATEGORY_NAME_EXISTS",
            "A category with this name already exists.",
          );
        throw error;
      }
      if (!category)
        throw new HttpError(404, "CATEGORY_NOT_FOUND", "Category not found.");
      response.json({
        category: {
          id: category.id,
          name: category.name,
          isActive: category.isActive,
        },
      });
    }),
  );

  return router;
}
