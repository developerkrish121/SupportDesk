import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";

const safeRequestId = /^[A-Za-z0-9._-]{1,100}$/;

export const requestContext: RequestHandler = (request, response, next) => {
  const supplied = request.get("X-Request-ID");
  request.requestId =
    supplied && safeRequestId.test(supplied) ? supplied : randomUUID();
  response.setHeader("X-Request-ID", request.requestId);
  next();
};
