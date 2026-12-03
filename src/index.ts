import "./utils/loadEnv.js";
import { createApp } from "./app.js";
import { log } from "./utils/logger.js";

const port = Number(process.env.PORT) || 3000;
const app = createApp();

app.listen(port, () => {
  log("info", "server_start", { url: `http://localhost:${port}` });
});
