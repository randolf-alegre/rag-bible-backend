import { Router } from "express";
import { getHealth } from "../services/health.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const healthRouter = Router();

healthRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    const health = await getHealth();
    res.json(health);
  }),
);
