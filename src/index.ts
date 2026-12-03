import "./utils/loadEnv.js";
import { createApp } from "./app.js";
import { log } from "./utils/logger.js";

const app = createApp();

if (!process.env.VERCEL) {
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => {
    log("info", "server_start", { url: `http://localhost:${port}` });
  });
}

export default app;
