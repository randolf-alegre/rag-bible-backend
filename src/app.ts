import "./utils/loadEnv.js";
import express, { type NextFunction, type Request, type Response } from "express";
import { healthRouter } from "./controllers/health.controller.js";
import { questionRouter } from "./controllers/question.controller.js";
import { log } from "./utils/logger.js";
import { requestLogger } from "./utils/requestLogger.js";

export function createApp() {
  const app = express();

  app.use((req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept");
    if (req.method === "OPTIONS") {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.use(requestLogger);
  app.use(express.json({ limit: "16kb" }));
  app.use("/health", healthRouter);
  app.use("/questions", questionRouter);

  app.use((_req, res) => {
    res.status(404).json({ message: "Not found" });
  });

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    log("error", "request_error", {
      requestId: res.locals.requestId,
      method: req.method,
      path: req.originalUrl,
      message: err instanceof Error ? err.message : "Unknown error",
    });
    res.status(500).json({ message: "Internal server error" });
  });

  return app;
}

const app = createApp();

export default app;
