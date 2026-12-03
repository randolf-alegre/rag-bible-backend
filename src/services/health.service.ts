import type { HealthStatus } from "../models/health.model.js";

export async function getHealth(): Promise<HealthStatus> {
  return {
    status: "ok",
    timestamp: new Date().toISOString(),
  };
}
