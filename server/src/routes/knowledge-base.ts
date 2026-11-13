import { Router } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import type { Environment } from "../config/env.js";
import {
  authenticate,
  requireCsrf,
  requireMembership,
} from "../middleware/auth.js";
import { Article, articleStatuses } from "../models/article.js";
import { KbCategory } from "../models/kb-category.js";
import { recordAudit } from "../services/audit.js";
import { asyncRoute, HttpError, validate } from "../utils/http.js";

const slugify = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 160) || "article";
const normalizedName = (value: string) =>
  value.trim().replace(/\s+/g, " ").toLowerCase();
const categoryBody = z
  .object({
    name: z.string().trim().min(2).max(80),
    description: z.string().trim().max(300).default(""),
  })
  .strict();
const articleBody = z
  .object({
    title: z.string().trim().min(3).max(160),
    summary: z.string().trim().min(10).max(500),
    content: z.string().trim().min(20).max(50_000),
    categoryId: z.string().regex(/^[a-f\d]{24}$/i),
  })
  .strict();
const pageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  search: z.string().trim().max(100).optional(),
  status: z.enum(articleStatuses).optional(),
  categoryId: z
    .string()
    .regex(/^[a-f\d]{24}$/i)
    .optional(),
});

function safeContent(content: string) {
  if (
    /<\/?[a-z][^>]*>/i.test(content) ||
    /javascript\s*:/i.test(content) ||
    /on\w+\s*=/i.test(content)
  )
    throw new HttpError(
      400,
      "UNSAFE_CONTENT",
      "Raw HTML and unsafe links are not allowed.",
    );
  return content;
}

async function activeCategory(workspaceId: string, categoryId: string) {
  const category = await KbCategory.findOne({
    _id: categoryId,
    workspaceId,
    isActive: true,
  });
  if (!category)
    throw new HttpError(
      400,
      "INVALID_CATEGORY",
      "Choose an active Knowledge Base category.",
    );
  return category;
}

async function uniqueSlug(
  workspaceId: string,
  title: string,
  excludeId?: string,
) {
  const base = slugify(title);
  for (let suffix = 0; suffix < 100; suffix += 1) {
    const slug = suffix ? `${base}-${suffix + 1}` : base;
    if (
      !(await Article.exists({
        workspaceId,
        slug,
        ...(excludeId ? { _id: { $ne: excludeId } } : {}),
      }))
    )
      return slug;
  }
  return `${base}-${new Types.ObjectId().toString()}`;
}

type ArticleDtoSource = Record<string, unknown>;
const articleDto = (article: ArticleDtoSource) => ({
  id: article._id,
  title: article.title,
  slug: article.slug,
  summary: article.summary,
  content: article.content,
  category: article.categoryId,
  status: article.status,
  author: article.authorId,
  lastEditedBy: article.lastEditedBy,
  publishedAt: article.publishedAt,
  createdAt: article.createdAt,
  updatedAt: article.updatedAt,
});

export function knowledgeBaseRouter(environment: Environment) {
  const router = Router({ mergeParams: true });
  router.use(authenticate(environment), requireMembership());

  router.get(
    "/public/categories",
    asyncRoute(async (request, response) => {
      const categoryIds = await Article.find({
        workspaceId: request.params.workspaceId,
        status: "Published",
      }).distinct("categoryId");
      const categories = await KbCategory.find({
        _id: { $in: categoryIds },
        workspaceId: request.params.workspaceId,
        isActive: true,
      })
        .sort({ name: 1 })
        .select("name slug description")
        .lean();
      response.json({ categories });
    }),
  );
  const publicList = asyncRoute(async (request, response) => {
    const query = validate(pageQuery.omit({ status: true }), request.query);
    const filter: Record<string, unknown> = {
      workspaceId: request.params.workspaceId,
      status: "Published",
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.search ? { $text: { $search: query.search } } : {}),
    };
    const [articles, total] = await Promise.all([
      Article.find(filter)
        .sort(
          query.search
            ? { score: { $meta: "textScore" } }
            : { publishedAt: -1 },
        )
        .skip((query.page - 1) * query.limit)
        .limit(query.limit)
        .populate("categoryId", "name slug")
        .select("title slug summary categoryId publishedAt updatedAt")
        .lean(),
      Article.countDocuments(filter),
    ]);
    response.json({
      articles: articles.map(articleDto),
      pagination: {
        page: query.page,
        pages: Math.ceil(total / query.limit),
        total,
      },
    });
  });
  router.get("/public/articles", publicList);
  router.get("/public/search", publicList);
  router.get(
    "/public/articles/:slug",
    asyncRoute(async (request, response) => {
      const slug = validate(
        z.string().regex(/^[a-z0-9-]{2,180}$/),
        request.params.slug,
      );
      const article = await Article.findOne({
        workspaceId: request.params.workspaceId,
        slug,
        status: "Published",
      })
        .populate("categoryId", "name slug")
        .select("title slug summary content categoryId publishedAt updatedAt")
        .lean();
      if (!article)
        throw new HttpError(404, "ARTICLE_NOT_FOUND", "Article not found.");
      const related = await Article.find({
        workspaceId: request.params.workspaceId,
        status: "Published",
        categoryId: article.categoryId,
        _id: { $ne: article._id },
      })
        .sort({ publishedAt: -1 })
        .limit(3)
        .select("title slug summary")
        .lean();
      response.json({
        article: articleDto(article),
        related: related.map(articleDto),
      });
    }),
  );

  router.get(
    "/categories",
    asyncRoute(async (request, response) => {
      const filter = {
        workspaceId: request.params.workspaceId,
        ...(request.membership!.role === "admin" ? {} : { isActive: true }),
      };
      response.json({
        categories: await KbCategory.find(filter).sort({ name: 1 }).lean(),
      });
    }),
  );
  router.post(
    "/categories",
    requireCsrf(environment),
    requireMembership(["admin"]),
    asyncRoute(async (request, response) => {
      const data = validate(categoryBody, request.body);
      const name = data.name.replace(/\s+/g, " ");
      const category = await KbCategory.create({
        workspaceId: request.params.workspaceId as string,
        name,
        normalizedName: normalizedName(name),
        slug: slugify(name),
        description: data.description,
      });
      await recordAudit({
        workspaceId: category.workspaceId,
        actorId: request.auth!.user._id,
        action: "KB_CATEGORY_CREATED",
        targetType: "KbCategory",
        targetId: category._id,
      });
      response.status(201).json({ category });
    }),
  );
  router.patch(
    "/categories/:categoryId",
    requireCsrf(environment),
    requireMembership(["admin"]),
    asyncRoute(async (request, response) => {
      const data = validate(
        z
          .object({
            name: z.string().trim().min(2).max(80).optional(),
            description: z.string().trim().max(300).optional(),
            isActive: z.boolean().optional(),
          })
          .refine((value) => Object.keys(value).length > 0),
        request.body,
      );
      const update: Record<string, unknown> = { ...data };
      if (data.name)
        Object.assign(update, {
          name: data.name.replace(/\s+/g, " "),
          normalizedName: normalizedName(data.name),
          slug: slugify(data.name),
        });
      const category = await KbCategory.findOneAndUpdate(
        {
          _id: request.params.categoryId as string,
          workspaceId: request.params.workspaceId,
        },
        update,
        { returnDocument: "after" },
      );
      if (!category)
        throw new HttpError(404, "CATEGORY_NOT_FOUND", "Category not found.");
      await recordAudit({
        workspaceId: category.workspaceId,
        actorId: request.auth!.user._id,
        action: "KB_CATEGORY_UPDATED",
        targetType: "KbCategory",
        targetId: category._id,
      });
      response.json({ category });
    }),
  );

  router.get(
    "/articles",
    requireMembership(["admin", "agent"]),
    asyncRoute(async (request, response) => {
      const query = validate(pageQuery, request.query);
      const filter: Record<string, unknown> = {
        workspaceId: request.params.workspaceId,
        ...(query.status ? { status: query.status } : {}),
        ...(query.categoryId ? { categoryId: query.categoryId } : {}),
        ...(query.search ? { $text: { $search: query.search } } : {}),
      };
      const [articles, total] = await Promise.all([
        Article.find(filter)
          .sort({ updatedAt: -1 })
          .skip((query.page - 1) * query.limit)
          .limit(query.limit)
          .populate("categoryId", "name slug")
          .populate("authorId", "name")
          .lean(),
        Article.countDocuments(filter),
      ]);
      response.json({
        articles: articles.map(articleDto),
        pagination: {
          page: query.page,
          pages: Math.ceil(total / query.limit),
          total,
        },
      });
    }),
  );
  router.post(
    "/articles",
    requireCsrf(environment),
    requireMembership(["admin", "agent"]),
    asyncRoute(async (request, response) => {
      const data = validate(articleBody, request.body);
      await activeCategory(
        request.params.workspaceId as string,
        data.categoryId,
      );
      const article = await Article.create({
        ...data,
        content: safeContent(data.content),
        workspaceId: request.params.workspaceId as string,
        slug: await uniqueSlug(
          request.params.workspaceId as string,
          data.title,
        ),
        authorId: request.auth!.user._id,
        lastEditedBy: request.auth!.user._id,
      });
      response.status(201).json({ article: articleDto(article.toObject()) });
    }),
  );
  router.get(
    "/articles/:articleId",
    requireMembership(["admin", "agent"]),
    asyncRoute(async (request, response) => {
      const article = await Article.findOne({
        _id: request.params.articleId as string,
        workspaceId: request.params.workspaceId,
      })
        .populate("categoryId", "name slug")
        .lean();
      if (!article)
        throw new HttpError(404, "ARTICLE_NOT_FOUND", "Article not found.");
      response.json({ article: articleDto(article) });
    }),
  );
  router.patch(
    "/articles/:articleId",
    requireCsrf(environment),
    requireMembership(["admin", "agent"]),
    asyncRoute(async (request, response) => {
      const data = validate(
        articleBody.partial().refine((value) => Object.keys(value).length > 0),
        request.body,
      );
      const existing = await Article.findOne({
        _id: request.params.articleId as string,
        workspaceId: request.params.workspaceId,
      });
      if (
        !existing ||
        (request.membership!.role === "agent" &&
          !existing.authorId.equals(request.auth!.user._id))
      )
        throw new HttpError(404, "ARTICLE_NOT_FOUND", "Article not found.");
      if (data.categoryId)
        await activeCategory(
          request.params.workspaceId as string,
          data.categoryId,
        );
      if (data.content) data.content = safeContent(data.content);
      Object.assign(existing, data, { lastEditedBy: request.auth!.user._id });
      if (data.title)
        existing.slug = await uniqueSlug(
          request.params.workspaceId as string,
          data.title,
          existing.id,
        );
      await existing.save();
      response.json({ article: articleDto(existing.toObject()) });
    }),
  );

  for (const [path, status, action] of [
    ["publish", "Published", "KB_ARTICLE_PUBLISHED"],
    ["unpublish", "Draft", "KB_ARTICLE_UNPUBLISHED"],
    ["archive", "Archived", "KB_ARTICLE_ARCHIVED"],
    ["restore", "Draft", "KB_ARTICLE_RESTORED"],
  ] as const)
    router.post(
      `/articles/:articleId/${path}`,
      requireCsrf(environment),
      requireMembership(["admin"]),
      asyncRoute(async (request, response) => {
        const article = await Article.findOne({
          _id: request.params.articleId as string,
          workspaceId: request.params.workspaceId,
        });
        if (!article)
          throw new HttpError(404, "ARTICLE_NOT_FOUND", "Article not found.");
        if (path === "publish")
          await activeCategory(
            request.params.workspaceId as string,
            article.categoryId.toString(),
          );
        article.status = status;
        article.publishedAt =
          status === "Published"
            ? (article.publishedAt ?? new Date())
            : undefined;
        article.lastEditedBy = request.auth!.user._id;
        await article.save();
        await recordAudit({
          workspaceId: article.workspaceId,
          actorId: request.auth!.user._id,
          action,
          targetType: "Article",
          targetId: article._id,
        });
        response.json({ article: articleDto(article.toObject()) });
      }),
    );
  return router;
}
