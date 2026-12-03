import type { NextFunction, Request, Response } from "express";
import { consumeRateLimit } from "../services/rateLimit.service.js";

export const FAQ_RATE_LIMIT = 10;
export const QUESTION_RATE_LIMIT = 3;

export function rateLimit(bucket: string, limit: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    enforceRateLimit(bucket, limit, req, res, next);
  };
}

function enforceRateLimit(
  bucket: string,
  limit: number,
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const key = req.ip || req.socket.remoteAddress || "unknown";
  const result = consumeRateLimit(bucket, key, limit);

  res.setHeader("RateLimit-Limit", String(result.limit));
  res.setHeader("RateLimit-Remaining", String(result.remaining));

  if (!result.allowed) {
    res.setHeader("Retry-After", String(result.retryAfterSeconds));
    res.locals.footprint = { outcome: "rate_limited" };
    res.status(429).json({ message: "Too many requests" });
    return;
  }

  next();
}
